// server.js - GearGuard Backend (Node.js + Express + SQLite)

const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('.')); // Serve frontend files from current directory

// Database setup
const db = new sqlite3.Database('gearguard.db', (err) => {
    if (err) console.error('Database error:', err);
    else console.log('Connected to GearGuard SQLite database');
    initDatabase();
});

// Initialize database tables
function initDatabase() {
    db.serialize(() => {
        // Equipment table
        db.run(`CREATE TABLE IF NOT EXISTS equipment (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            serial TEXT UNIQUE NOT NULL,
            department TEXT,
            employee TEXT,
            purchase_date TEXT,
            warranty_end TEXT,
            location TEXT,
            default_team TEXT NOT NULL,
            default_tech TEXT,
            status TEXT DEFAULT 'active',
            open_requests INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        )`);

        // Maintenance requests table
        db.run(`CREATE TABLE IF NOT EXISTS maintenance_requests (
            id TEXT PRIMARY KEY,
            subject TEXT NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('corrective', 'preventive')),
            equipment_id TEXT NOT NULL,
            team TEXT NOT NULL,
            technician TEXT,
            scheduled_date TEXT,
            stage TEXT NOT NULL DEFAULT 'new' CHECK(stage IN ('new', 'in_progress', 'repaired', 'scrap')),
            hours_spent REAL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY(equipment_id) REFERENCES equipment(id)
        )`);

        // Maintenance teams table
        db.run(`CREATE TABLE IF NOT EXISTS maintenance_teams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            technicians TEXT NOT NULL
        )`);

        // Insert default teams
        const teams = [
            ['Team A', '["John Doe", "Jane Smith"]'],
            ['Team B', '["Mike Johnson", "Sarah Wilson"]'],
            ['Team C', '["David Brown", "Lisa Chen"]']
        ];
        
        const stmt = db.prepare('INSERT OR IGNORE INTO maintenance_teams (name, technicians) VALUES (?, ?)');
        teams.forEach(([name, techs]) => stmt.run(name, techs));
        stmt.finalize();

        // Add some demo data if database is empty
        db.get('SELECT COUNT(*) as count FROM equipment', (err, row) => {
            if (!err && row.count === 0) {
                console.log('📊 Adding demo data...');
                addDemoData();
            }
        });
    });
}

// Add demo data function
function addDemoData() {
    const demoEquipment = [
        {
            id: Date.now().toString() + '1',
            name: 'Industrial Printer HP-2000',
            serial: 'HP2000-001',
            department: 'Production',
            employee: 'John Smith',
            purchase_date: '2023-01-15',
            warranty_end: '2025-01-15',
            location: 'Floor 1 - Station A',
            default_team: 'Team A',
            default_tech: 'John Doe',
            created_at: new Date().toISOString()
        },
        {
            id: Date.now().toString() + '2',
            name: 'CNC Machine Model X',
            serial: 'CNC-X-002',
            department: 'Manufacturing',
            employee: 'Sarah Johnson',
            purchase_date: '2022-06-10',
            warranty_end: '2024-06-10',
            location: 'Floor 2 - Bay 3',
            default_team: 'Team B',
            default_tech: 'Mike Johnson',
            created_at: new Date().toISOString()
        },
        {
            id: Date.now().toString() + '3',
            name: 'Quality Control Scanner',
            serial: 'QCS-004',
            department: 'Quality Assurance',
            employee: 'Lisa Chen',
            purchase_date: '2023-08-05',
            warranty_end: '2025-08-05',
            location: 'QA Lab',
            default_team: 'Team A',
            default_tech: 'Jane Smith',
            created_at: new Date().toISOString()
        }
    ];

    // Insert demo equipment
    const equipStmt = db.prepare(`INSERT INTO equipment 
        (id, name, serial, department, employee, purchase_date, warranty_end, 
         location, default_team, default_tech, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    
    demoEquipment.forEach(equip => {
        equipStmt.run(equip.id, equip.name, equip.serial, equip.department, 
                     equip.employee, equip.purchase_date, equip.warranty_end,
                     equip.location, equip.default_team, equip.default_tech, equip.created_at);
    });
    equipStmt.finalize();

    // Add demo maintenance requests
    setTimeout(() => {
        const demoRequests = [
            {
                id: Date.now().toString() + 'r1',
                subject: 'Routine Maintenance Check',
                type: 'preventive',
                equipment_id: demoEquipment[0].id,
                team: 'Team A',
                technician: 'John Doe',
                scheduled_date: '2024-12-30',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            },
            {
                id: Date.now().toString() + 'r2',
                subject: 'Paper Jam Issue',
                type: 'corrective',
                equipment_id: demoEquipment[0].id,
                team: 'Team A',
                technician: 'Jane Smith',
                stage: 'in_progress',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            },
            {
                id: Date.now().toString() + 'r3',
                subject: 'Monthly Calibration',
                type: 'preventive',
                equipment_id: demoEquipment[1].id,
                team: 'Team B',
                technician: 'Mike Johnson',
                scheduled_date: '2025-01-15',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            }
        ];

        const reqStmt = db.prepare(`INSERT INTO maintenance_requests 
            (id, subject, type, equipment_id, team, technician, scheduled_date, stage, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        
        demoRequests.forEach(req => {
            reqStmt.run(req.id, req.subject, req.type, req.equipment_id, 
                       req.team, req.technician, req.scheduled_date || null, 
                       req.stage || 'new', req.created_at, req.updated_at);
        });
        reqStmt.finalize();

        // Update equipment open counts
        updateEquipmentOpenCounts();
        console.log('✅ Demo data added successfully!');
    }, 100);
}

// === EQUIPMENT APIs ===
app.get('/api/equipment', (req, res) => {
    const { search, status, department } = req.query;
    
    let query = `SELECT * FROM equipment`;
    let params = [];
    let conditions = [];
    
    if (search) {
        conditions.push('(name LIKE ? OR serial LIKE ?)');
        params.push(`%${search}%`, `%${search}%`);
    }
    
    if (status) {
        conditions.push('status = ?');
        params.push(status);
    }
    
    if (department) {
        conditions.push('department = ?');
        params.push(department);
    }
    
    if (conditions.length > 0) {
        query += ' WHERE ' + conditions.join(' AND ');
    }
    
    query += ' ORDER BY created_at DESC';
    
    db.all(query, params, (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/equipment', (req, res) => {
    const { name, serial, department, employee, purchase_date, warranty_end, 
            location, default_team, default_tech } = req.body;
    
    // Validate required fields
    if (!name || !serial || !default_team) {
        return res.status(400).json({ error: 'Name, serial, and team are required' });
    }
    
    const id = Date.now().toString();
    const created_at = new Date().toISOString();
    
    db.run(`INSERT INTO equipment 
            (id, name, serial, department, employee, purchase_date, warranty_end, 
             location, default_team, default_tech, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, name, serial, department, employee, purchase_date, warranty_end, 
         location, default_team, default_tech, created_at],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            updateEquipmentOpenCounts();
            res.json({ id, success: true });
        }
    );
});

app.get('/api/equipment/:id', (req, res) => {
    db.get('SELECT * FROM equipment WHERE id = ?', [req.params.id], (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!row) return res.status(404).json({ error: 'Equipment not found' });
        res.json(row);
    });
});

app.put('/api/equipment/:id', (req, res) => {
    const { status } = req.body;
    if (!['active', 'scrapped'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
    }
    
    db.run('UPDATE equipment SET status = ?, open_requests = 0 WHERE id = ?', 
        [status, req.params.id], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            updateEquipmentOpenCounts();
            res.json({ success: true });
        }
    );
});

// === MAINTENANCE REQUEST APIs ===
app.get('/api/requests', (req, res) => {
    const { stage, team, technician } = req.query;
    
    let query = `SELECT mr.*, e.name as equipment_name 
                 FROM maintenance_requests mr 
                 JOIN equipment e ON mr.equipment_id = e.id`;
    let params = [];
    let conditions = [];
    
    if (stage) {
        conditions.push('mr.stage = ?');
        params.push(stage);
    }
    
    if (team) {
        conditions.push('mr.team = ?');
        params.push(team);
    }
    
    if (technician) {
        conditions.push('mr.technician LIKE ?');
        params.push(`%${technician}%`);
    }
    
    if (conditions.length > 0) {
        query += ' WHERE ' + conditions.join(' AND ');
    }
    
    query += ' ORDER BY mr.updated_at DESC';
    
    db.all(query, params, (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/requests', (req, res) => {
    const { subject, type, equipment_id, team, technician, scheduled_date } = req.body;
    
    // Business rules validation
    if (!subject || !equipment_id || !team) {
        return res.status(400).json({ error: 'Subject, equipment, and team required' });
    }
    
    // Check if equipment exists and is active
    db.get('SELECT status FROM equipment WHERE id = ?', [equipment_id], (err, equip) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!equip || equip.status === 'scrapped') {
            return res.status(400).json({ error: 'Equipment not found or scrapped' });
        }
        
        // Preventive requires scheduled date
        if (type === 'preventive' && !scheduled_date) {
            return res.status(400).json({ error: 'Scheduled date required for preventive maintenance' });
        }
        
        const id = Date.now().toString();
        const now = new Date().toISOString();
        
        db.run(`INSERT INTO maintenance_requests 
                (id, subject, type, equipment_id, team, technician, scheduled_date, 
                 created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, subject, type, equipment_id, team, technician, scheduled_date || null, now, now],
            function(err) {
                if (err) return res.status(500).json({ error: err.message });
                updateEquipmentOpenCounts();
                res.json({ id, success: true });
            }
        );
    });
});

app.put('/api/requests/:id', (req, res) => {
    const { stage, hours_spent } = req.body;
    const validStages = ['new', 'in_progress', 'repaired', 'scrap'];
    
    if (!validStages.includes(stage)) {
        return res.status(400).json({ error: 'Invalid stage' });
    }
    
    // SCRAP BUSINESS LOGIC - Critical workflow enforcement
    if (stage === 'scrap') {
        db.run('UPDATE equipment SET status = "scrapped", open_requests = 0 WHERE id = (SELECT equipment_id FROM maintenance_requests WHERE id = ?)',
            [req.params.id], (err) => {
                if (err) return res.status(500).json({ error: err.message });
                completeStageTransition(req.params.id, stage, 0);
            }
        );
    } else {
        const hours = parseFloat(hours_spent) || 0;
        // Auto-prompt hours for repaired (handled frontend, but validate here)
        completeStageTransition(req.params.id, stage, stage === 'repaired' ? hours : 0);
    }
});

function completeStageTransition(requestId, stage, hoursSpent) {
    const now = new Date().toISOString();
    db.run(`UPDATE maintenance_requests 
            SET stage = ?, hours_spent = ?, updated_at = ? 
            WHERE id = ?`,
        [stage, hoursSpent, now, requestId],
        (err) => {
            if (err) return res.status(500).json({ error: err.message });
            updateEquipmentOpenCounts();
            res.json({ success: true });
        }
    );
}

// === CALENDAR API (Preventive only) ===
app.get('/api/calendar/preventive', (req, res) => {
    const { month, year } = req.query;
    const startDate = `${year}-${month.padStart(2, '0')}-01`;
    const endDate = new Date(year, month, 0).toISOString().split('T')[0];
    
    db.all(`SELECT mr.*, e.name as equipment_name 
            FROM maintenance_requests mr 
            JOIN equipment e ON mr.equipment_id = e.id 
            WHERE mr.type = 'preventive' 
            AND mr.scheduled_date BETWEEN ? AND ?
            ORDER BY mr.scheduled_date`,
        [startDate, endDate],
        (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows);
        }
    );
});

// === UTILITY FUNCTIONS ===
function updateEquipmentOpenCounts() {
    db.all(`SELECT mr.equipment_id 
            FROM maintenance_requests mr 
            WHERE mr.stage IN ('new', 'in_progress')`, 
        (err, openRequests) => {
            if (err) return console.error(err);
            
            const openCountMap = {};
            openRequests.forEach(req => {
                openCountMap[req.equipment_id] = (openCountMap[req.equipment_id] || 0) + 1;
            });
            
            db.all('SELECT id FROM equipment', (err, equipments) => {
                equipments.forEach(equip => {
                    const count = openCountMap[equip.id] || 0;
                    db.run('UPDATE equipment SET open_requests = ? WHERE id = ?', [count, equip.id]);
                });
            });
        }
    );
}

// === TEAMS API ===
app.get('/api/teams', (req, res) => {
    db.all('SELECT * FROM maintenance_teams', (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows.map(team => ({
            ...team,
            technicians: JSON.parse(team.technicians)
        })));
    });
});

// === Serve Frontend ===
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'gearguard.html'));
});

// Test connection page
app.get('/test', (req, res) => {
    res.sendFile(path.join(__dirname, 'test-connection.html'));
});



// Start server
app.listen(PORT, () => {
    console.log(`🚀 GearGuard ERP Server running on http://localhost:${PORT}`);
    console.log(`📁 Database: gearguard.db`);
    console.log(`📂 Frontend served from current directory`);
});