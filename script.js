/**
 * CPU Scheduling Simulator - Core Logic
 */

// --- State Management ---
let processes = [];
let simulationRunning = false;
let simulationTime = 0;
let simulationInterval = null;
let currentAlgorithm = 'fcfs';
let timeQuantum = 2;
let ganttData = []; 
let readyQueue = [];
let completedProcesses = [];
let simProcesses = []; // For simulation execution
let isStepMode = false;
let executionLog = [];
let stepCount = 0;
let currentGanttBlock = null; // Track current live block
let currentGanttStart = 0;
let colors = [
    '#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#6366f1', 
    '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#06b6d4'
];

// Simulation State Variables (moved to global for step mode)
let currentTime = 0;
let finishedCount = 0;
let currentActiveProcess = null;
let lastSwitchTime = 0;
let queue = [];
let timeInCurrentQuantum = 0;

// --- DOM Elements ---
const processList = document.getElementById('process-list');
const btnAddProcess = document.getElementById('btn-add-process');
const btnSimulate = document.getElementById('btn-simulate');
const btnStep = document.getElementById('btn-step');
const btnReset = document.getElementById('btn-reset');
const btnRandom = document.getElementById('btn-random');
const algoSelect = document.getElementById('algo-select');
const rrOptions = document.getElementById('rr-options');
const priorityOptions = document.getElementById('priority-options');
const priorityPreemptive = document.getElementById('priority-preemptive');
const timeQuantumInput = document.getElementById('time-quantum');
const themeToggle = document.getElementById('theme-toggle');
const themeIcon = document.getElementById('theme-icon');
const simSpeedSelect = document.getElementById('sim-speed');
const btnExportJson = document.getElementById('btn-export-json');
const btnExportCsv = document.getElementById('btn-export-csv');

// --- Initialization ---
function init() {
    // Initial processes
    generateExampleScenario();
    
    // Event Listeners
    btnAddProcess.addEventListener('click', () => addProcess());
    btnSimulate.addEventListener('click', () => startSimulation(false));
    btnStep.addEventListener('click', () => {
        if (!simulationRunning) startSimulation(true);
        else runStep();
    });
    btnReset.addEventListener('click', resetSimulation);
    btnRandom.addEventListener('click', generateRandomProcesses);
    algoSelect.addEventListener('change', handleAlgoChange);
    themeToggle.addEventListener('click', toggleTheme);
    btnExportJson.addEventListener('click', exportJSON);
    btnExportCsv.addEventListener('click', exportCSV);
    
    handleAlgoChange();
}

// --- Process Management ---
function addProcess(at = 0, bt = 5, pri = 1) {
    const id = processes.length + 1;
    const process = {
        id: `P${id}`,
        arrivalTime: parseInt(at),
        burstTime: parseInt(bt),
        priority: parseInt(pri),
        color: colors[(id - 1) % colors.length]
    };
    processes.push(process);
    renderProcessTable();
}

function renderProcessTable() {
    processList.innerHTML = '';
    processes.forEach((p, index) => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td><span class="pid-badge" style="border-left: 4px solid ${p.color}; padding-left: 8px;">${p.id}</span></td>
            <td><input type="number" min="0" value="${p.arrivalTime}" onchange="updateProcess(${index}, 'arrivalTime', this.value)"></td>
            <td><input type="number" min="1" value="${p.burstTime}" onchange="updateProcess(${index}, 'burstTime', this.value)"></td>
            <td class="priority-col ${algoSelect.value !== 'priority' ? 'hidden' : ''}">
                <input type="number" min="1" value="${p.priority}" onchange="updateProcess(${index}, 'priority', this.value)">
            </td>
            <td>
                <button class="btn-delete" onclick="deleteProcess(${index})">
                    <i data-lucide="trash-2"></i>
                </button>
            </td>
        `;
        processList.appendChild(row);
    });
    lucide.createIcons();
    updateLegend();
}

window.updateProcess = (index, field, value) => {
    processes[index][field] = parseInt(value) || 0;
};

window.deleteProcess = (index) => {
    processes.splice(index, 1);
    processes.forEach((p, i) => p.id = `P${i + 1}`);
    renderProcessTable();
};

function generateRandomProcesses() {
    processes = [];
    const count = Math.floor(Math.random() * 3) + 3;
    for (let i = 0; i < count; i++) {
        addProcess(
            Math.floor(Math.random() * 10),
            Math.floor(Math.random() * 8) + 1,
            Math.floor(Math.random() * 5) + 1
        );
    }
}

function generateExampleScenario() {
    processes = [];
    addProcess(0, 4, 2);
    addProcess(1, 3, 1);
    addProcess(2, 1, 3);
    addProcess(3, 2, 2);
}

// --- UI Handling ---
function handleAlgoChange() {
    currentAlgorithm = algoSelect.value;
    rrOptions.classList.toggle('hidden', currentAlgorithm !== 'rr');
    priorityOptions.classList.toggle('hidden', currentAlgorithm !== 'priority');
    const priCols = document.querySelectorAll('.priority-col');
    priCols.forEach(col => col.classList.toggle('hidden', currentAlgorithm !== 'priority'));
}

function toggleTheme() {
    document.body.classList.toggle('light-theme');
    const isLight = document.body.classList.contains('light-theme');
    themeIcon.setAttribute('data-lucide', isLight ? 'sun' : 'moon');
    lucide.createIcons();
}

// --- Simulation Engine ---
function startSimulation(stepMode) {
    if (processes.length === 0) {
        alert("Please add at least one process.");
        return;
    }
    
    resetSimulationState();
    simulationRunning = true;
    isStepMode = stepMode;
    btnSimulate.disabled = true;
    algoSelect.disabled = true;
    btnAddProcess.disabled = true;
    
    // Prepare processes
    simProcesses = processes.map(p => ({
        ...p,
        remainingTime: p.burstTime,
        completionTime: 0,
        turnaroundTime: 0,
        waitingTime: 0,
        responseTime: -1,
        startTime: -1
    }));

    currentTime = 0;
    finishedCount = 0;
    currentActiveProcess = null;
    lastSwitchTime = 0;
    queue = [];
    timeInCurrentQuantum = 0;

    if (!isStepMode) {
        const speed = parseInt(simSpeedSelect.value);
        simulationInterval = setInterval(runStep, speed);
    } else {
        runStep(); // Run first step
    }
}

function runStep() {
    if (finishedCount === simProcesses.length) {
        clearInterval(simulationInterval);
        finalizeSimulation();
        return;
    }

    // 1. Check for newly arrived processes
    simProcesses.forEach(p => {
        if (p.arrivalTime === currentTime && !queue.includes(p) && p.remainingTime > 0 && p !== currentActiveProcess) {
            queue.push(p);
        }
    });

    let nextProcess = null;
    let action = "";
    let reason = "";
    let logIcon = "play";

    // 2. Algorithm Logic
    switch (currentAlgorithm) {
        case 'fcfs':
            if (currentActiveProcess && currentActiveProcess.remainingTime > 0) {
                nextProcess = currentActiveProcess;
                action = `Continuing ${nextProcess.id}`;
                reason = `${nextProcess.id} arrived first and is still executing.`;
                logIcon = "play";
            } else if (queue.length > 0) {
                nextProcess = queue.shift();
                action = `${nextProcess.id} selected`;
                reason = `It was the first in the ready queue (FCFS).`;
                logIcon = "play";
            }
            break;

        case 'sjf':
            if (currentActiveProcess && currentActiveProcess.remainingTime > 0) {
                nextProcess = currentActiveProcess;
                action = `Continuing ${nextProcess.id}`;
                reason = `Non-preemptive SJF: ${nextProcess.id} must finish its burst.`;
                logIcon = "play";
            } else {
                const available = simProcesses.filter(p => p.arrivalTime <= currentTime && p.remainingTime > 0);
                if (available.length > 0) {
                    const sorted = available.sort((a, b) => a.burstTime - b.burstTime || a.arrivalTime - b.arrivalTime);
                    nextProcess = sorted[0];
                    action = `${nextProcess.id} selected`;
                    reason = `It has the shortest burst time (${nextProcess.burstTime}) among available processes.`;
                    logIcon = "play";
                    queue = queue.filter(p => p !== nextProcess);
                }
            }
            break;

        case 'srtf':
            const availableSRTF = simProcesses.filter(p => p.arrivalTime <= currentTime && p.remainingTime > 0);
            if (availableSRTF.length > 0) {
                const sorted = availableSRTF.sort((a, b) => a.remainingTime - b.remainingTime || a.arrivalTime - b.arrivalTime);
                nextProcess = sorted[0];
                
                if (currentActiveProcess && nextProcess !== currentActiveProcess) {
                    action = `Preempted ${currentActiveProcess.id} by ${nextProcess.id}`;
                    reason = `${nextProcess.id} has a shorter remaining time (${nextProcess.remainingTime}) than ${currentActiveProcess.id} (${currentActiveProcess.remainingTime}).`;
                    logIcon = "refresh-cw";
                } else {
                    action = currentActiveProcess ? `Continuing ${nextProcess.id}` : `${nextProcess.id} selected`;
                    reason = `${nextProcess.id} has the shortest remaining time (${nextProcess.remainingTime}).`;
                    logIcon = currentActiveProcess ? "play" : "play";
                }
                queue = queue.filter(p => p !== nextProcess);
            }
            break;

        case 'priority':
            const isPre = priorityPreemptive.checked;
            if (!isPre && currentActiveProcess && currentActiveProcess.remainingTime > 0) {
                nextProcess = currentActiveProcess;
                action = `Continuing ${nextProcess.id}`;
                reason = `Non-preemptive Priority: ${nextProcess.id} continues until completion.`;
                logIcon = "play";
            } else {
                const availablePri = simProcesses.filter(p => p.arrivalTime <= currentTime && p.remainingTime > 0);
                if (availablePri.length > 0) {
                    const sorted = availablePri.sort((a, b) => a.priority - b.priority || a.arrivalTime - b.arrivalTime);
                    nextProcess = sorted[0];
                    
                    if (currentActiveProcess && nextProcess !== currentActiveProcess && isPre) {
                        action = `Preempted ${currentActiveProcess.id} by ${nextProcess.id}`;
                        reason = `${nextProcess.id} has higher priority (${nextProcess.priority}) than ${currentActiveProcess.id} (${currentActiveProcess.priority}).`;
                        logIcon = "refresh-cw";
                    } else {
                        action = currentActiveProcess ? `Continuing ${nextProcess.id}` : `${nextProcess.id} selected`;
                        reason = `${nextProcess.id} has the highest priority (${nextProcess.priority}).`;
                        logIcon = "play";
                    }
                    queue = queue.filter(p => p !== nextProcess);
                }
            }
            break;

        case 'rr':
            const q = parseInt(timeQuantumInput.value);
            if (currentActiveProcess && currentActiveProcess.remainingTime > 0) {
                if (timeInCurrentQuantum < q) {
                    nextProcess = currentActiveProcess;
                    action = `Continuing ${nextProcess.id}`;
                    reason = `Time quantum (${timeInCurrentQuantum}/${q}) has not expired.`;
                    logIcon = "play";
                } else {
                    action = `Time quantum expired for ${currentActiveProcess.id}`;
                    reason = `${currentActiveProcess.id} executed for ${q} units and is moved to the back of the queue.`;
                    logIcon = "clock";
                    queue.push(currentActiveProcess);
                    nextProcess = queue.shift();
                    if (nextProcess) {
                        action += `, ${nextProcess.id} selected`;
                    }
                    timeInCurrentQuantum = 0;
                }
            } else if (queue.length > 0) {
                nextProcess = queue.shift();
                action = `${nextProcess.id} selected`;
                reason = `Previous process finished or CPU was idle; taking next from queue.`;
                logIcon = "play";
                timeInCurrentQuantum = 0;
            }
            break;
    }

    if (!nextProcess) {
        action = "CPU Idle";
        reason = "No processes have arrived or are ready to execute.";
        logIcon = "pause";
    }

    // 3. Execution
    if (nextProcess) {
        if (nextProcess !== currentActiveProcess) {
            // Finish old block or idle block if any
            if (currentActiveProcess || lastSwitchTime < currentTime) {
                // If it was idle, we already have a recordGantt call logic below
            }
            
            // Create new block
            currentGanttBlock = createGanttBlock(nextProcess.id, nextProcess.color);
            currentGanttStart = currentTime;
            lastSwitchTime = currentTime;
            addTimeMarker(currentTime * 40, currentTime); // Marker at block start
            
            if (nextProcess.responseTime === -1) {
                nextProcess.responseTime = currentTime - nextProcess.arrivalTime;
            }
            if (nextProcess.startTime === -1) nextProcess.startTime = currentTime;
        }

        nextProcess.remainingTime--;
        currentTime++;
        if (currentAlgorithm === 'rr') timeInCurrentQuantum++;
        
        // Update current block width
        updateGanttBlock(currentGanttBlock, currentGanttStart, currentTime);

        if (nextProcess.remainingTime === 0) {
            nextProcess.completionTime = currentTime;
            nextProcess.turnaroundTime = nextProcess.completionTime - nextProcess.arrivalTime;
            nextProcess.waitingTime = nextProcess.turnaroundTime - nextProcess.burstTime;
            finishedCount++;
            
            // Finalize block marker
            addTimeMarker(currentTime * 40, currentTime);
            
            action = `${nextProcess.id} completed`;
            reason = `${nextProcess.id} has finished its burst time.`;
            logIcon = "check-circle";
            
            timeInCurrentQuantum = 0;
            currentActiveProcess = null;
            currentGanttBlock = null;
        } else {
            currentActiveProcess = nextProcess;
        }
    } else {
        // CPU is IDLE
        if (currentActiveProcess) {
             currentActiveProcess = null;
             currentGanttBlock = null;
        }
        
        // Handle Idle block visualization
        if (!currentGanttBlock || currentGanttBlock.dataset.type !== 'IDLE') {
            currentGanttBlock = createGanttBlock('IDLE', null);
            currentGanttBlock.dataset.type = 'IDLE';
            currentGanttStart = currentTime;
            addTimeMarker(currentTime * 40, currentTime); // Marker at idle start
        }
        
        currentTime++;
        updateGanttBlock(currentGanttBlock, currentGanttStart, currentTime);
        // Only add marker if something changes or it's the end? 
        // Let's add a marker at the very end of idle too if it finishes.
    }

    stepCount++;
    generateExplanationStep(currentTime, action, reason, logIcon, nextProcess);
    updateUI(currentTime, currentActiveProcess, queue);
}

// --- Explanation Renderer ---
function generateExplanationStep(time, action, reason, icon, process) {
    const log = {
        step: stepCount,
        time: time,
        action: action,
        reason: reason,
        icon: icon,
        pid: process ? process.id : 'IDLE',
        color: process ? process.color : 'var(--text-secondary)'
    };
    executionLog.push(log);
    renderExplanation(log);
}

function renderExplanation(log) {
    const container = document.getElementById('explanation-log');
    const stepCounter = document.getElementById('step-counter');
    
    if (log.step === 1) container.innerHTML = ''; // Clear empty message
    
    stepCounter.textContent = `Step: ${log.step}`;
    
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    
    // Format PID in action text
    const formattedAction = log.action.replace(/(P\d+)/g, `<span class="pid-tag" style="background: ${log.color}">$1</span>`);
    const formattedReason = log.reason.replace(/(P\d+)/g, `<span class="pid-tag" style="background: ${log.color}">$1</span>`);

    entry.innerHTML = `
        <div class="log-header">
            <span class="log-time">Time = ${log.time - 1} &rarr; ${log.time}</span>
            <span class="step-label">#${log.step}</span>
        </div>
        <div class="log-action">
            <i data-lucide="${log.icon}" class="icon-${log.icon}"></i>
            <span>${formattedAction}</span>
        </div>
        <div class="log-reason">
            ${formattedReason}
        </div>
    `;
    
    container.appendChild(entry);
    lucide.createIcons();
    
    // Auto-scroll
    container.scrollTo({
        top: container.scrollHeight,
        behavior: 'smooth'
    });
}

// --- UI Updates ---
function createGanttBlock(pid, color) {
    const container = document.getElementById('gantt-chart');
    const block = document.createElement('div');
    block.className = `gantt-block ${pid === 'IDLE' ? 'idle' : ''}`;
    if (color) block.style.backgroundColor = color;
    block.textContent = pid === 'IDLE' ? '' : pid;
    
    // Add tooltip (content updated dynamically)
    block.addEventListener('mouseenter', (e) => {
        const start = block.dataset.start;
        const end = block.dataset.end;
        showTooltip(e, `<strong>${pid}</strong><br>Start: ${start}<br>End: ${end}<br>Duration: ${end - start}`);
    });
    block.addEventListener('mouseleave', hideTooltip);
    
    container.appendChild(block);
    
    // Initial marker
    if (container.children.length === 1) addTimeMarker(0, 0);
    
    return block;
}

function updateGanttBlock(block, start, end) {
    if (!block) return;
    const scale = 40;
    block.style.width = `${(end - start) * scale}px`;
    block.dataset.start = start;
    block.dataset.end = end;
}

function addTimeMarker(position, time) {
    const timeline = document.getElementById('gantt-timeline');
    const marker = document.createElement('div');
    marker.className = 'time-marker';
    marker.style.left = `${position}px`;
    marker.textContent = time;
    timeline.appendChild(marker);
}

function updateUI(time, currentProcess, q) {
    document.getElementById('clock-time').textContent = time;
    if (currentProcess) {
        updateCPUStatus('RUNNING', currentProcess.id);
        document.getElementById('process-remaining').textContent = `Remaining: ${currentProcess.remainingTime}`;
    } else {
        updateCPUStatus('IDLE', '-');
        document.getElementById('process-remaining').textContent = 'Waiting...';
    }

    const queueContainer = document.getElementById('ready-queue');
    queueContainer.innerHTML = '';
    if (q.length === 0) {
        queueContainer.innerHTML = '<div class="empty-queue-msg">Queue is empty</div>';
    } else {
        q.forEach(p => {
            const item = document.createElement('div');
            item.className = 'queue-item';
            item.style.backgroundColor = p.color;
            item.innerHTML = `${p.id} <span class="remaining-tag">${p.remainingTime}</span>`;
            queueContainer.appendChild(item);
        });
    }
}

function updateCPUStatus(state, pid) {
    const value = document.querySelector('#cpu-status .status-value');
    const sub = document.querySelector('#cpu-status .status-sub');
    value.textContent = state;
    value.className = `status-value ${state.toLowerCase()}`;
    sub.textContent = state === 'IDLE' ? 'Waiting for tasks' : 'Executing process';
    document.querySelector('#current-process-card .status-value').textContent = pid;
}

const tooltip = document.getElementById('tooltip');
function showTooltip(e, content) {
    tooltip.innerHTML = content;
    tooltip.style.opacity = '1';
    tooltip.style.left = `${e.pageX + 10}px`;
    tooltip.style.top = `${e.pageY + 10}px`;
}

function hideTooltip() { tooltip.style.opacity = '0'; }

function resetSimulationState() {
    simulationTime = 0;
    stepCount = 0;
    executionLog = [];
    document.getElementById('clock-time').textContent = '0';
    document.getElementById('step-counter').textContent = 'Step: 0';
    document.getElementById('explanation-log').innerHTML = '<div class="empty-log-msg">Press "Step" to start simulation and see explanations</div>';
    document.getElementById('gantt-chart').innerHTML = '';
    document.getElementById('gantt-timeline').innerHTML = '';
    document.getElementById('results-section').classList.add('hidden');
    updateCPUStatus('IDLE', '-');
}

function resetSimulation() {
    clearInterval(simulationInterval);
    simulationRunning = false;
    btnSimulate.disabled = false;
    algoSelect.disabled = false;
    btnAddProcess.disabled = false;
    resetSimulationState();
    renderProcessTable();
}

function finalizeSimulation() {
    simulationRunning = false;
    btnSimulate.disabled = false;
    algoSelect.disabled = false;
    btnAddProcess.disabled = false;
    document.getElementById('results-section').classList.remove('hidden');
    const resultsList = document.getElementById('results-list');
    resultsList.innerHTML = '';
    let totalTAT = 0, totalWT = 0;
    simProcesses.forEach(p => {
        totalTAT += p.turnaroundTime;
        totalWT += p.waitingTime;
        const row = document.createElement('tr');
        row.innerHTML = `<td>${p.id}</td><td>${p.arrivalTime}</td><td>${p.burstTime}</td><td>${p.completionTime}</td><td>${p.turnaroundTime}</td><td>${p.waitingTime}</td><td>${p.responseTime}</td>`;
        resultsList.appendChild(row);
    });
    document.getElementById('avg-tat').textContent = (totalTAT / simProcesses.length).toFixed(2);
    document.getElementById('avg-wt').textContent = (totalWT / simProcesses.length).toFixed(2);
    const maxCT = Math.max(...simProcesses.map(p => p.completionTime));
    document.getElementById('throughput').textContent = (simProcesses.length / maxCT).toFixed(2);
    
    renderChart();
    
    document.getElementById('results-section').scrollIntoView({ behavior: 'smooth' });
}

function renderChart() {
    const container = document.getElementById('performance-chart');
    container.innerHTML = '';
    
    const maxVal = Math.max(...simProcesses.map(p => Math.max(p.turnaroundTime, p.waitingTime)));
    
    simProcesses.forEach(p => {
        const row = document.createElement('div');
        row.className = 'chart-row';
        
        const tatWidth = (p.turnaroundTime / maxVal) * 100;
        const wtWidth = (p.waitingTime / maxVal) * 100;
        
        row.innerHTML = `
            <div class="chart-label">${p.id}</div>
            <div class="chart-bars">
                <div class="bar bar-tat" style="width: 0%" data-value="${p.turnaroundTime}"></div>
                <div class="bar bar-wt" style="width: 0%" data-value="${p.waitingTime}"></div>
            </div>
        `;
        container.appendChild(row);
        
        // Trigger animation
        setTimeout(() => {
            row.querySelector('.bar-tat').style.width = `${tatWidth}%`;
            row.querySelector('.bar-wt').style.width = `${wtWidth}%`;
        }, 100);
    });
}

function updateLegend() {
    const legend = document.getElementById('gantt-legend');
    legend.innerHTML = '';
    processes.forEach(p => {
        const item = document.createElement('div');
        item.className = 'legend-item';
        item.innerHTML = `<div class="color-box" style="background: ${p.color}"></div><span>${p.id}</span>`;
        legend.appendChild(item);
    });
}

function exportJSON() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(simProcesses, null, 2));
    downloadFile(dataStr, "simulation_results.json");
}

function exportCSV() {
    let csvContent = "data:text/csv;charset=utf-8,Process,Arrival,Burst,CT,TAT,WT,RT\n";
    simProcesses.forEach(p => {
        csvContent += `${p.id},${p.arrivalTime},${p.burstTime},${p.completionTime},${p.turnaroundTime},${p.waitingTime},${p.responseTime}\n`;
    });
    downloadFile(encodeURI(csvContent), "simulation_results.csv");
}

function downloadFile(data, filename) {
    const link = document.createElement("a");
    link.setAttribute("href", data);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

document.addEventListener('DOMContentLoaded', init);
