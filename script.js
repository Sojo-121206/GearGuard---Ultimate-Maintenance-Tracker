// script.js - GearGuard ERP Frontend Business Logic

// Global Data Stores (JSON storage simulation)
let equipmentData = [];
let maintenanceRequests = [];
let maintenanceTeams = [
    { name: 'Team A', technicians: ['John Doe', 'Jane Smith'] },
    { name: 'Team B', technicians: ['Mike Johnson', 'Sarah Wilson'] },
    { name: 'Team C', technicians: ['David Brown', 'Lisa Chen'] }
];

// Equipment Map for quick lookup
let equipmentMap = {};

// Current date for overdue calculations
const currentDate = new Date();
currentDate.setHours(0, 0, 0, 0);

// Initialize app
document.addEventListener('DOMContentLoaded', async function() {
    loadData();
    setupEventListeners();
    setupKanbanDragDrop();
    restoreSearchState(); // Restore previous search state
    renderEquipmentList();
    renderKanban();
    await renderCalendar(); // Make calendar rendering async
    updateCounts();
});

// === DATA STORAGE ===
function loadData() {
    // Load from localStorage (simulates JSON persistence)
    const savedEquip = localStorage.getItem('gearguard_equipment');
    const savedRequests = localStorage.getItem('gearguard_requests');
    
    if (savedEquip) equipmentData = JSON.parse(savedEquip);
    if (savedRequests) maintenanceRequests = JSON.parse(savedRequests);
    
    buildEquipmentMap();
}

function saveData() {
    localStorage.setItem('gearguard_equipment', JSON.stringify(equipmentData));
    localStorage.setItem('gearguard_requests', JSON.stringify(maintenanceRequests));
    buildEquipmentMap();
}

// === NAVIGATION ===
function setupEventListeners() {
    // Tab switching
    document.querySelectorAll('.nav-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            switchTab(e.target.dataset.tab);
        });
    });

    // Equipment form
    document.getElementById('equipmentFormData').addEventListener('submit', createEquipment);
    document.getElementById('requestFormData').addEventListener('submit', createRequest);

    // Filter listeners
    document.getElementById('equipSearch').addEventListener('input', filterEquipment);
    document.getElementById('equipFilter').addEventListener('change', filterEquipment);
}

function switchTab(tabName) {
    // Hide all tabs
    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.nav-tab').forEach(tab => tab.classList.remove('active'));
    
    // Show selected tab
    document.getElementById(tabName).classList.add('active');
    event.target.classList.add('active');
    
    // Refresh views
    if (tabName === 'equipment') renderEquipmentList();
    if (tabName === 'maintenance') renderKanban();
    if (tabName === 'calendar') renderCalendar(); // This will now be async
}

// === EQUIPMENT MANAGEMENT ===
function showEquipmentForm() {
    document.getElementById('equipmentForm').classList.remove('hidden');
}

function hideEquipmentForm() {
    document.getElementById('equipmentForm').classList.add('hidden');
    document.getElementById('equipmentFormData').reset();
}

async function createEquipment(e) {
    e.preventDefault();
    
    const equipmentData = {
        name: document.getElementById('equipName').value,
        serial: document.getElementById('equipSerial').value,
        department: document.getElementById('equipDept').value,
        employee: document.getElementById('equipEmployee').value,
        purchase_date: document.getElementById('equipPurchase').value,
        warranty_end: document.getElementById('equipWarranty').value,
        location: document.getElementById('equipLocation').value,
        default_team: document.getElementById('equipTeam').value,
        default_tech: document.getElementById('equipTech').value
    };

    try {
        const response = await fetch('/api/equipment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(equipmentData)
        });

        if (response.ok) {
            renderEquipmentList();
            hideEquipmentForm();
            showNotification('Equipment created successfully!', 'success');
        } else {
            const error = await response.json();
            showNotification(`Error: ${error.error}`, 'error');
        }
    } catch (error) {
        console.error('Error creating equipment:', error);
        showNotification('Error creating equipment', 'error');
    }
}

function buildEquipmentMap() {
    equipmentMap = {};
    equipmentData.forEach(equip => {
        equipmentMap[equip.id] = equip;
        updateEquipmentOpenCount(equip.id);
    });
    populateEquipmentDropdown();
}

function populateEquipmentDropdown() {
    const select = document.getElementById('reqEquipment');
    select.innerHTML = '<option value="">Select Equipment</option>';
    
    const activeEquipment = equipmentData.filter(eq => eq.status === 'active');
    activeEquipment.forEach(equip => {
        const option = document.createElement('option');
        option.value = equip.id;
        option.textContent = `${equip.name} (${equip.serial})`;
        select.appendChild(option);
    });
}

function updateEquipmentOpenCount(equipId) {
    const openCount = maintenanceRequests.filter(req => 
        req.equipmentId === equipId && 
        ['new', 'in_progress'].includes(req.stage)
    ).length;
    
    const equip = equipmentMap[equipId];
    if (equip) {
        equip.openRequests = openCount;
    }
}

// === EQUIPMENT LIST ===
async function renderEquipmentList() {
    const container = document.getElementById('equipmentList');
    const search = document.getElementById('equipSearch').value.toLowerCase();
    const filter = document.getElementById('equipFilter').value;
    
    try {
        // Build query parameters
        const params = new URLSearchParams();
        if (search.trim()) params.append('search', search.trim());
        if (filter) params.append('status', filter);
        
        // Fetch equipment from backend with filters
        const response = await fetch(`/api/equipment?${params.toString()}`);
        const equipmentData = response.ok ? await response.json() : [];
        
        // Store search state for persistence
        window.lastEquipmentSearch = { search, filter };
        
        container.innerHTML = equipmentData.map(equip => `
            <div class="equipment-card ${equip.status}" onclick="showEquipmentDetail('${equip.id}')">
                <h3>${equip.name}</h3>
                <div class="equipment-info">
                    <span><strong>Serial:</strong> ${equip.serial}</span>
                    <span><strong>Status:</strong> ${equip.status.toUpperCase()}</span>
                    <span><strong>Department:</strong> ${equip.department || 'N/A'}</span>
                    <span><strong>Location:</strong> ${equip.location || 'N/A'}</span>
                    <span><strong>Team:</strong> ${equip.default_team}</span>
                    <span><strong>Tech:</strong> ${equip.default_tech || 'N/A'}</span>
                </div>
                ${equip.open_requests > 0 ? `
                    <div class="smart-button" onclick="event.stopPropagation(); showMaintenanceRequests('${equip.id}')">
                        <span class="button-text">Maintenance</span>
                        <span class="open-count">${equip.open_requests}</span>
                    </div>
                ` : ''}
            </div>
        `).join('');
        
        // Update search result count
        updateSearchResultCount('equipment', equipmentData.length);
        
    } catch (error) {
        console.error('Error loading equipment:', error);
        container.innerHTML = '<div class="error-message">Error loading equipment data</div>';
    }
}

async function showMaintenanceRequests(equipmentId) {
    try {
        // Fetch requests for this equipment
        const response = await fetch('/api/requests');
        const allRequests = response.ok ? await response.json() : [];
        
        const equipmentRequests = allRequests.filter(req => req.equipment_id === equipmentId);
        
        // Switch to maintenance tab and show filtered requests
        switchTab('maintenance');
        
        // Show notification with request count
        const equipment = await fetch(`/api/equipment/${equipmentId}`).then(r => r.json());
        showNotification(`Showing ${equipmentRequests.length} maintenance requests for ${equipment.name}`, 'info');
        
        // Filter kanban to show only this equipment's requests
        filterKanbanByEquipment(equipmentId);
        
    } catch (error) {
        console.error('Error loading maintenance requests:', error);
        showNotification('Error loading maintenance requests', 'error');
    }
}

function filterKanbanByEquipment(equipmentId) {
    // Add visual filter indicator
    const kanbanBoard = document.querySelector('.kanban-board');
    kanbanBoard.classList.add('filtered');
    
    // Store filter state
    window.currentEquipmentFilter = equipmentId;
    
    // Re-render kanban with filter
    renderKanban();
}

function filterEquipment() {
    // Debounce search to improve performance
    clearTimeout(window.searchTimeout);
    window.searchTimeout = setTimeout(() => {
        renderEquipmentList();
    }, 300);
}

// Enhanced search functionality
function updateSearchResultCount(type, count) {
    const countElement = document.getElementById(`${type}SearchCount`);
    if (countElement) {
        countElement.textContent = `${count} result${count !== 1 ? 's' : ''}`;
    }
}

// Restore search state on page load
function restoreSearchState() {
    if (window.lastEquipmentSearch) {
        const { search, filter } = window.lastEquipmentSearch;
        document.getElementById('equipSearch').value = search;
        document.getElementById('equipFilter').value = filter;
    }
}

function showEquipmentDetail(id) {
    // Smart button behavior - switch to maintenance tab
    switchTab('maintenance');
    showNotification(`Equipment ${equipmentMap[id]?.name || 'N/A'} details`, 'info');
}

// === MAINTENANCE REQUESTS ===
function showRequestForm() {
    document.getElementById('requestForm').classList.remove('hidden');
    document.getElementById('reqType').value = 'corrective';
    toggleScheduledDate();
    populateEquipmentDropdown();
}

function hideRequestForm() {
    document.getElementById('requestForm').classList.add('hidden');
    document.getElementById('requestFormData').reset();
}

function toggleScheduledDate() {
    const type = document.getElementById('reqType').value;
    const scheduledField = document.querySelector('.scheduled-date');
    scheduledField.style.display = type === 'preventive' ? 'block' : 'none';
    if (type === 'preventive') {
        document.getElementById('reqScheduled').required = true;
    }
}

function autoFillTeamTech() {
    const equipId = document.getElementById('reqEquipment').value;
    
    // Fetch equipment details from backend for auto-fill
    if (equipId) {
        fetch(`/api/equipment/${equipId}`)
            .then(response => response.json())
            .then(equipment => {
                if (equipment) {
                    document.getElementById('reqTeam').value = equipment.default_team || '';
                    document.getElementById('reqTech').value = equipment.default_tech || '';
                }
            })
            .catch(error => {
                console.error('Error fetching equipment details:', error);
            });
    }
}

async function createRequest(e) {
    e.preventDefault();
    
    const requestData = {
        subject: document.getElementById('reqSubject').value,
        type: document.getElementById('reqType').value,
        equipment_id: document.getElementById('reqEquipment').value,
        team: document.getElementById('reqTeam').value,
        technician: document.getElementById('reqTech').value,
        scheduled_date: document.getElementById('reqScheduled').value || null
    };

    try {
        const response = await fetch('/api/requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestData)
        });

        if (response.ok) {
            renderKanban();
            renderCalendar();
            renderEquipmentList(); // Update equipment open counts
            hideRequestForm();
            showNotification('Maintenance request created!', 'success');
        } else {
            const error = await response.json();
            showNotification(`Error: ${error.error}`, 'error');
        }
    } catch (error) {
        console.error('Error creating request:', error);
        showNotification('Error creating request', 'error');
    }
}

// === KANBAN BOARD ===
function setupKanbanDragDrop() {
    document.querySelectorAll('.kanban-cards').forEach(container => {
        container.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            container.classList.add('drag-over');
        });

        container.addEventListener('dragleave', (e) => {
            container.classList.remove('drag-over');
        });

        container.addEventListener('drop', (e) => {
            e.preventDefault();
            container.classList.remove('drag-over');
            
            if (window.draggedCard) {
                const stage = e.currentTarget.closest('.kanban-column').dataset.stage;
                const requestId = window.draggedCard.dataset.id;
                
                // Remove dragging class
                window.draggedCard.classList.remove('dragging');
                
                moveRequestToStage(requestId, stage);
                window.draggedCard = null;
            }
        });
    });

    // Handle drag end to clean up classes
    document.addEventListener('dragend', (e) => {
        if (e.target.classList.contains('kanban-card')) {
            e.target.classList.remove('dragging');
            document.querySelectorAll('.kanban-cards').forEach(container => {
                container.classList.remove('drag-over');
            });
        }
    });
}

async function renderKanban() {
    const stages = ['new', 'in_progress', 'repaired', 'scrap'];
    
    try {
        // Fetch requests from backend
        const response = await fetch('/api/requests');
        const allRequests = response.ok ? await response.json() : [];
        
        // Apply equipment filter if active
        const requests = window.currentEquipmentFilter ? 
            allRequests.filter(req => req.equipment_id === window.currentEquipmentFilter) : 
            allRequests;
        
        stages.forEach(stage => {
            const container = document.getElementById(`cards-${stage}`);
            const stageRequests = requests.filter(req => req.stage === stage);
            
            container.innerHTML = stageRequests.map(req => {
                const isOverdue = req.type === 'preventive' && 
                                req.scheduled_date && 
                                new Date(req.scheduled_date + 'T00:00:00') < new Date() &&
                                req.stage !== 'repaired' && req.stage !== 'scrap';
                
                const techInitials = req.technician ? 
                    req.technician.split(' ').map(n => n[0]).join('').toUpperCase() : 
                    'N/A';
                
                return `
                    <div class="kanban-card ${req.stage} ${isOverdue ? 'overdue' : ''}"
                         draggable="true" 
                         data-id="${req.id}"
                         ondragstart="handleDragStart(event)">
                        <h4>${req.subject}</h4>
                        <div class="card-equipment">${req.equipment_name || 'Unknown'}</div>
                        <div class="card-tech">
                            <div class="tech-avatar ${req.technician ? 'assigned' : 'unassigned'}" 
                                 title="${req.technician || 'Unassigned'}">${techInitials}</div>
                            <span class="tech-name">${req.technician || 'Unassigned'}</span>
                        </div>
                        ${req.type === 'preventive' && req.scheduled_date ? 
                            `<div class="card-date ${isOverdue ? 'overdue-date' : ''}">
                                <span class="date-icon">${isOverdue ? '⚠️' : '📅'}</span>
                                ${formatDate(req.scheduled_date)}
                            </div>` : ''}
                        ${req.stage === 'repaired' || req.stage === 'scrap' ? 
                            `<div class="card-hours">
                                <span class="hours-icon">⏱️</span>
                                ${req.hours_spent || 0} hrs
                            </div>` : ''}
                        ${isOverdue ? '<div class="overdue-indicator">OVERDUE</div>' : ''}
                    </div>
                `;
            }).join('');
        });
        
        // Update counts
        updateCounts(requests);
        
        // Show filter indicator
        const filterIndicator = document.getElementById('kanban-filter-indicator');
        if (window.currentEquipmentFilter && filterIndicator) {
            filterIndicator.style.display = 'block';
        }
        
    } catch (error) {
        console.error('Error loading kanban data:', error);
        stages.forEach(stage => {
            const container = document.getElementById(`cards-${stage}`);
            container.innerHTML = '<div class="error-message">Error loading requests</div>';
        });
    }
}

async function moveRequestToStage(requestId, newStage) {
    try {
        let hoursSpent = 0;
        
        // Prompt for hours when moving to repaired
        if (newStage === 'repaired') {
            const hours = prompt('Hours spent on repair:', '2.5');
            if (hours === null) return; // User cancelled
            hoursSpent = parseFloat(hours) || 0;
        }
        
        const response = await fetch(`/api/requests/${requestId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ stage: newStage, hours_spent: hoursSpent })
        });
        
        if (response.ok) {
            renderKanban();
            renderEquipmentList(); // Update equipment open counts
            showNotification(`Request moved to ${newStage.replace('_', ' ')}${hoursSpent > 0 ? ` (${hoursSpent} hours)` : ''}`, 'success');
        } else {
            const error = await response.json();
            showNotification(`Error: ${error.error}`, 'error');
        }
    } catch (error) {
        console.error('Error updating request stage:', error);
        showNotification('Error updating request', 'error');
    }
}

function updateCounts(requests = null) {
    if (!requests) return;
    
    const counts = {
        new: requests.filter(r => r.stage === 'new').length,
        progress: requests.filter(r => r.stage === 'in_progress').length,
        repaired: requests.filter(r => r.stage === 'repaired').length,
        scrap: requests.filter(r => r.stage === 'scrap').length
    };
    
    Object.keys(counts).forEach(stage => {
        const countEl = document.getElementById(`count-${stage}`);
        if (countEl) countEl.textContent = counts[stage];
    });
}

// === CALENDAR VIEW ===
async function renderCalendar() {
    const container = document.getElementById('calendarView');
    const today = new Date();
    const year = today.getFullYear();
    const month = today.getMonth();
    
    // Add month navigation header
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
    
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDate = new Date(firstDay);
    startDate.setDate(startDate.getDate() - firstDay.getDay());
    
    let calendarHTML = `
        <div class="calendar-navigation">
            <button class="btn btn-secondary" onclick="navigateMonth(-1)">‹ Previous</button>
            <h3>${monthNames[month]} ${year}</h3>
            <button class="btn btn-secondary" onclick="navigateMonth(1)">Next ›</button>
        </div>
        <div class="calendar-header">
            ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => 
                `<div class="calendar-day-header">${day}</div>`).join('')}
        </div>
        <div class="calendar-grid">
    `;
    
    try {
        // Fetch preventive maintenance requests from backend API
        const response = await fetch(`/api/calendar/preventive?month=${month + 1}&year=${year}`);
        const preventiveRequests = response.ok ? await response.json() : [];
        
        for (let i = 0; i < 42; i++) {
            const date = new Date(startDate);
            date.setDate(startDate.getDate() + i);
            
            const dayRequests = preventiveRequests.filter(req => {
                const reqDate = new Date(req.scheduled_date + 'T00:00:00');
                return reqDate.getTime() === date.getTime();
            });
            
            const isCurrentMonth = date.getMonth() === month;
            const isToday = date.toDateString() === today.toDateString();
            const isPast = date < today && !isToday;
            
            let dayClass = '';
            if (dayRequests.length > 0) dayClass += 'has-events ';
            if (isToday) dayClass += 'today ';
            if (isPast) dayClass += 'past ';
            if (!isCurrentMonth) dayClass += 'other-month ';
            
            const dayContent = isCurrentMonth ? date.getDate() : '';
            
            calendarHTML += `
                <div class="calendar-day ${dayClass}" onclick="createPreventiveRequest('${formatDateISO(date)}')">
                    <div class="day-number">${dayContent}</div>
                    <div class="day-events">
                        ${dayRequests.map(req => {
                            const isOverdue = req.stage === 'new' && isPast;
                            const statusIcon = req.stage === 'new' ? '⏰' : 
                                             req.stage === 'in_progress' ? '🔧' : 
                                             req.stage === 'repaired' ? '✅' : '❌';
                            return `<div class="calendar-event ${isOverdue ? 'overdue' : ''}" 
                                         onclick="event.stopPropagation(); showRequestDetails('${req.id}')" 
                                         title="${req.subject} - ${req.equipment_name}">
                                ${req.subject.slice(0,15)}${req.subject.length > 15 ? '...' : ''} ${statusIcon}
                            </div>`;
                        }).join('')}
                    </div>
                </div>
            `;
        }
        
        calendarHTML += '</div>';
        container.innerHTML = calendarHTML;
        
    } catch (error) {
        console.error('Error loading calendar data:', error);
        container.innerHTML = `
            <div class="error-message">
                <p>Error loading calendar data. Please try again.</p>
                <button class="btn btn-primary" onclick="renderCalendar()">Retry</button>
            </div>
        `;
    }
}

// Calendar navigation
let currentCalendarDate = new Date();

function navigateMonth(direction) {
    currentCalendarDate.setMonth(currentCalendarDate.getMonth() + direction);
    renderCalendar();
}

function createPreventiveRequest(date) {
    document.getElementById('reqType').value = 'preventive';
    document.getElementById('reqScheduled').value = date;
    switchTab('maintenance');
    showRequestForm();
    toggleScheduledDate();
}

function showRequestDetails(requestId) {
    // Find the request in our data
    const request = maintenanceRequests.find(req => req.id === requestId);
    if (request) {
        // For now, just show an alert with details
        // In a full implementation, this would open a modal or detail view
        const equipment = equipmentMap[request.equipmentId];
        alert(`Request: ${request.subject}\nEquipment: ${equipment ? equipment.name : 'Unknown'}\nStatus: ${request.stage}\nTechnician: ${request.technician || 'Unassigned'}`);
    }
}

// === UTILITY FUNCTIONS ===
function handleDragStart(event) {
    event.dataTransfer.effectAllowed = 'move';
    event.target.classList.add('dragging');
    
    // Store the dragged card reference
    window.draggedCard = event.target;
}

function getTechInitials(name) {
    return name ? name.split(' ').map(n => n[0]).join('').toUpperCase() : 'N/A';
}

function formatDate(dateStr) {
    return new Date(dateStr).toLocaleDateString('en-US', { 
        month: 'short', 
        day: 'numeric' 
    });
}

function formatDateISO(date) {
    return date.toISOString().split('T')[0];
}

function showNotification(message, type = 'info') {
    // Remove existing notifications
    const existing = document.querySelectorAll('.notification');
    existing.forEach(n => n.remove());
    
    // Create new notification
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    
    document.body.appendChild(notification);
    
    // Auto-remove after 3 seconds
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease forwards';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

// Export for testing (optional)
window.GearGuard = {
    equipmentData,
    maintenanceRequests,
    saveData,
    renderKanban,
    renderEquipmentList
};