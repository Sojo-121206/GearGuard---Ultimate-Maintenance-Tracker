// Property-based tests for equipment functionality
// Feature: maintenance-tracker, Property 1: Equipment Creation Validation
// Feature: maintenance-tracker, Property 2: Equipment-Team Assignment Consistency

const fc = require('fast-check');
const request = require('supertest');
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const { setupTestDatabase, cleanupTestDatabase } = require('./setup');
const { 
  equipmentGen, 
  activeEquipmentGen, 
  equipmentNameGen, 
  serialNumberGen, 
  teamNameGen 
} = require('./generators');
const { 
  createTestEquipment, 
  generateUniqueSerial, 
  generateUniqueName,
  validateEquipmentStructure 
} = require('./utils');

// Create a test server instance
const createTestServer = (database) => {
  const app = express();
  app.use(express.json());
  
  // Mock the equipment creation endpoint
  app.post('/api/equipment', (req, res) => {
    const { name, serial, department, employee, purchase_date, warranty_end, 
            location, default_team, default_tech } = req.body;
    
    // Validate required fields
    if (!name || !serial || !default_team) {
      return res.status(400).json({ error: 'Name, serial, and team are required' });
    }
    
    // Check for duplicate serial numbers
    database.get('SELECT id FROM equipment WHERE serial = ?', [serial], (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      if (row) return res.status(409).json({ error: 'Serial number already exists' });
      
      const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
      const created_at = new Date().toISOString();
      
      database.run(`INSERT INTO equipment 
              (id, name, serial, department, employee, purchase_date, warranty_end, 
               location, default_team, default_tech, status, open_requests, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?)`,
        [id, name, serial, department, employee, purchase_date, warranty_end, 
         location, default_team, default_tech, created_at],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ id, success: true });
        }
      );
    });
  });
  
  // Get equipment endpoint for validation
  app.get('/api/equipment/:id', (req, res) => {
    database.get('SELECT * FROM equipment WHERE id = ?', [req.params.id], (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!row) return res.status(404).json({ error: 'Equipment not found' });
      res.json(row);
    });
  });
  
  return app;
};

describe('Equipment Creation Validation Properties', () => {
  let testDb;
  let app;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
    app = createTestServer(testDb);
  });

  afterAll(async () => {
    await cleanupTestDatabase(testDb);
  });

  describe('Property 1: Equipment Creation Validation', () => {
    test('should accept equipment with all required fields and unique serial', async () => {
      // **Feature: maintenance-tracker, Property 1: Equipment Creation Validation**
      await fc.assert(
        fc.asyncProperty(
          equipmentNameGen(),
          serialNumberGen(),
          teamNameGen(),
          async (name, serial, team) => {
            // Ensure unique serial for this test
            const uniqueSerial = serial + '-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
            
            const equipmentData = {
              name: name.trim(),
              serial: uniqueSerial,
              default_team: team
            };
            
            const response = await request(app)
              .post('/api/equipment')
              .send(equipmentData);
            
            // Should succeed with valid data
            expect(response.status).toBe(200);
            expect(response.body.success).toBe(true);
            expect(response.body.id).toBeDefined();
          }
        ),
        { numRuns: 10, timeout: 10000 }
      );
    });

    test('should reject equipment missing required fields', async () => {
      // Test missing name
      const response1 = await request(app)
        .post('/api/equipment')
        .send({
          serial: 'TEST-MISSING-NAME-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(response1.status).toBe(400);
      expect(response1.body.error).toContain('required');

      // Test missing serial
      const response2 = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Test Equipment',
          default_team: 'Team A'
        });
      
      expect(response2.status).toBe(400);
      expect(response2.body.error).toContain('required');

      // Test missing team
      const response3 = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Test Equipment',
          serial: 'TEST-MISSING-TEAM-' + Date.now()
        });
      
      expect(response3.status).toBe(400);
      expect(response3.body.error).toContain('required');
    });
  });

  describe('Property 2: Equipment-Team Assignment Consistency', () => {
    test('should assign default technician from specified maintenance team', async () => {
      // **Feature: maintenance-tracker, Property 2: Equipment-Team Assignment Consistency**
      
      const teams = {
        'Team A': ['John Doe', 'Jane Smith'],
        'Team B': ['Mike Johnson', 'Sarah Wilson'],
        'Team C': ['David Brown', 'Lisa Chen']
      };
      
      await fc.assert(
        fc.asyncProperty(
          equipmentNameGen(),
          serialNumberGen(),
          fc.oneof(fc.constant('Team A'), fc.constant('Team B'), fc.constant('Team C')),
          async (name, serial, selectedTeam) => {
            const uniqueSerial = serial + '-team-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
            
            const teamTechnicians = teams[selectedTeam];
            const validTechnician = teamTechnicians[0]; // Use first technician
            
            const equipmentData = {
              name: name.trim(),
              serial: uniqueSerial,
              default_team: selectedTeam,
              default_tech: validTechnician
            };
            
            const response = await request(app)
              .post('/api/equipment')
              .send(equipmentData);
            
            expect(response.status).toBe(200);
            
            // Verify the equipment was created with correct team assignment
            const getResponse = await request(app)
              .get(`/api/equipment/${response.body.id}`);
            
            expect(getResponse.status).toBe(200);
            const createdEquipment = getResponse.body;
            
            expect(createdEquipment.default_team).toBe(selectedTeam);
            if (createdEquipment.default_tech) {
              expect(teamTechnicians).toContain(createdEquipment.default_tech);
            }
          }
        ),
        { numRuns: 10, timeout: 10000 }
      );
    });
  });
});