// Property-based tests for calendar and preventive maintenance functionality
// Feature: maintenance-tracker, Property 6: Preventive Maintenance Scheduling

const fc = require('fast-check');
const request = require('supertest');
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const { setupTestDatabase, cleanupTestDatabase } = require('./setup');
const { 
  preventiveRequestGen,
  equipmentGen,
  dateGen,
  requestSubjectGen,
  teamNameGen,
  technicianGen
} = require('./generators');
const { 
  createTestEquipment,
  createTestRequest,
  validateRequestStructure
} = require('./utils');

// Create a test server instance with calendar endpoints
const createTestServer = (database) => {
  const app = express();
  app.use(express.json());
  
  // Equipment creation endpoint
  app.post('/api/equipment', (req, res) => {
    const { name, serial, department, employee, purchase_date, warranty_end, 
            location, default_team, default_tech } = req.body;
    
    if (!name || !serial || !default_team) {
      return res.status(400).json({ error: 'Name, serial, and team are required' });
    }
    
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
  
  // Maintenance request creation endpoint
  app.post('/api/requests', (req, res) => {
    const { subject, type, equipment_id, team, technician, scheduled_date } = req.body;
    
    if (!subject || !equipment_id || !team) {
      return res.status(400).json({ error: 'Subject, equipment, and team required' });
    }
    
    // Check if equipment exists and is active
    database.get('SELECT status FROM equipment WHERE id = ?', [equipment_id], (err, equip) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!equip || equip.status === 'scrapped') {
        return res.status(400).json({ error: 'Equipment not found or scrapped' });
      }
      
      // Preventive requires scheduled date
      if (type === 'preventive' && !scheduled_date) {
        return res.status(400).json({ error: 'Scheduled date required for preventive maintenance' });
      }
      
      const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
      const now = new Date().toISOString();
      
      database.run(`INSERT INTO maintenance_requests 
              (id, subject, type, equipment_id, team, technician, scheduled_date, 
               created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, subject, type, equipment_id, team, technician, scheduled_date || null, now, now],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ id, success: true });
        }
      );
    });
  });
  
  // Calendar API endpoint
  app.get('/api/calendar/preventive', (req, res) => {
    const { month, year } = req.query;
    const startDate = `${year}-${month.padStart(2, '0')}-01`;
    const endDate = new Date(year, month, 0).toISOString().split('T')[0];
    
    database.all(`SELECT mr.*, e.name as equipment_name 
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
  
  return app;
};

describe('Preventive Maintenance Scheduling Properties', () => {
  let testDb;
  let app;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
    app = createTestServer(testDb);
  });

  afterAll(async () => {
    await cleanupTestDatabase(testDb);
  });

  describe('Property 6: Preventive Maintenance Scheduling', () => {
    test('should require scheduled date for preventive maintenance requests', async () => {
      // **Feature: maintenance-tracker, Property 6: Preventive Maintenance Scheduling**
      
      // First create equipment for the test
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Test Equipment',
          serial: 'PREV-TEST-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      await fc.assert(
        fc.asyncProperty(
          requestSubjectGen(),
          teamNameGen(),
          fc.option(technicianGen()),
          async (subject, team, technician) => {
            // Test preventive maintenance without scheduled date - should fail
            const requestWithoutDate = {
              subject: subject,
              type: 'preventive',
              equipment_id: equipmentId,
              team: team,
              technician: technician
              // No scheduled_date
            };
            
            const response = await request(app)
              .post('/api/requests')
              .send(requestWithoutDate);
            
            // Should fail because preventive maintenance requires scheduled date
            expect(response.status).toBe(400);
            expect(response.body.error).toContain('Scheduled date required');
          }
        ),
        { numRuns: 5, timeout: 10000 }
      );
    });

    test('should accept preventive maintenance requests with scheduled date', async () => {
      // First create equipment for the test
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Test Equipment 2',
          serial: 'PREV-TEST-2-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      await fc.assert(
        fc.asyncProperty(
          requestSubjectGen(),
          teamNameGen(),
          fc.option(technicianGen()),
          dateGen(),
          async (subject, team, technician, scheduledDate) => {
            const requestWithDate = {
              subject: subject,
              type: 'preventive',
              equipment_id: equipmentId,
              team: team,
              technician: technician,
              scheduled_date: scheduledDate
            };
            
            const response = await request(app)
              .post('/api/requests')
              .send(requestWithDate);
            
            // Should succeed with scheduled date
            expect(response.status).toBe(200);
            expect(response.body.success).toBe(true);
            expect(response.body.id).toBeDefined();
          }
        ),
        { numRuns: 10, timeout: 15000 }
      );
    });

    test('should display preventive maintenance requests in calendar queries', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Calendar Test Equipment',
          serial: 'CAL-TEST-' + Date.now(),
          default_team: 'Team B'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      await fc.assert(
        fc.asyncProperty(
          requestSubjectGen(),
          fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
          async (subject, scheduledDate) => {
            const dateStr = scheduledDate.toISOString().split('T')[0];
            const month = scheduledDate.getMonth() + 1;
            const year = scheduledDate.getFullYear();
            
            // Create preventive maintenance request
            const requestResponse = await request(app)
              .post('/api/requests')
              .send({
                subject: subject,
                type: 'preventive',
                equipment_id: equipmentId,
                team: 'Team B',
                scheduled_date: dateStr
              });
            
            expect(requestResponse.status).toBe(200);
            
            // Query calendar for that month
            const calendarResponse = await request(app)
              .get(`/api/calendar/preventive?month=${month}&year=${year}`);
            
            expect(calendarResponse.status).toBe(200);
            const calendarRequests = calendarResponse.body;
            
            // The created request should appear in the calendar
            const foundRequest = calendarRequests.find(req => 
              req.id === requestResponse.body.id && 
              req.scheduled_date === dateStr &&
              req.type === 'preventive'
            );
            
            expect(foundRequest).toBeDefined();
            expect(foundRequest.subject).toBe(subject);
            expect(foundRequest.equipment_name).toBe('Calendar Test Equipment');
          }
        ),
        { numRuns: 8, timeout: 20000 }
      );
    });

    test('should not include corrective maintenance in calendar queries', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Corrective Test Equipment',
          serial: 'CORR-TEST-' + Date.now(),
          default_team: 'Team C'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create corrective maintenance request (no scheduled date)
      const correctiveResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Corrective Maintenance Test',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team C'
        });
      
      expect(correctiveResponse.status).toBe(200);
      
      // Query calendar for current month
      const now = new Date();
      const calendarResponse = await request(app)
        .get(`/api/calendar/preventive?month=${now.getMonth() + 1}&year=${now.getFullYear()}`);
      
      expect(calendarResponse.status).toBe(200);
      const calendarRequests = calendarResponse.body;
      
      // Corrective maintenance should not appear in calendar
      const foundCorrectiveRequest = calendarRequests.find(req => 
        req.id === correctiveResponse.body.id
      );
      
      expect(foundCorrectiveRequest).toBeUndefined();
    });
  });
});