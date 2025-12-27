// Test setup file for GearGuard
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Global test configuration
global.testConfig = {
  dbPath: ':memory:', // Use in-memory database for tests
  port: 3001, // Different port for test server
  timeout: 5000
};

// Setup test database
global.setupTestDatabase = () => {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(':memory:', (err) => {
      if (err) {
        reject(err);
        return;
      }
      
      // Initialize test database with same schema as production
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
        )`, (err) => {
          if (err) {
            reject(err);
            return;
          }
          
          // Insert test teams
          const teams = [
            ['Team A', '["John Doe", "Jane Smith"]'],
            ['Team B', '["Mike Johnson", "Sarah Wilson"]'],
            ['Team C', '["David Brown", "Lisa Chen"]']
          ];
          
          const stmt = db.prepare('INSERT INTO maintenance_teams (name, technicians) VALUES (?, ?)');
          teams.forEach(([name, techs]) => stmt.run(name, techs));
          stmt.finalize(() => {
            resolve(db);
          });
        });
      });
    });
  });
};

// Cleanup function
global.cleanupTestDatabase = (db) => {
  return new Promise((resolve) => {
    if (db) {
      db.close((err) => {
        if (err) console.error('Error closing test database:', err);
        resolve();
      });
    } else {
      resolve();
    }
  });
};

// Jest timeout
jest.setTimeout(10000);

// Export functions for use in tests
module.exports = {
  setupTestDatabase: global.setupTestDatabase,
  cleanupTestDatabase: global.cleanupTestDatabase
};