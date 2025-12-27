// Unit tests for calendar component functionality
// Tests date click functionality, monthly navigation, and preventive request display

const request = require('supertest');
const express = require('express');
const { setupTestDatabase, cleanupTestDatabase } = require('./setup');

// Create a test server instance
const createTestServer = (database) => {
  const app = express();
  app.use(express.json());
  
  // Equipment creation endpoint
  app.post('/api/equipment', (req, res) => {
    const { name, serial, default_team } = req.body;
    
    if (!name || !serial || !default_team) {
      return res.status(400).json({ error: 'Name, serial, and team are required' });
    }
    
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    const created_at = new Date().toISOString();
    
    database.run(`INSERT INTO equipment 
            (id, name, serial, default_team, status, open_requests, created_at)
            VALUES (?, ?, ?, ?, 'active', 0, ?)`,
      [id, name, serial, default_team, created_at],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id, success: true });
      }
    );
  });
  
  // Maintenance request creation endpoint
  app.post('/api/requests', (req, res) => {
    const { subject, type, equipment_id, team, scheduled_date } = req.body;
    
    if (!subject || !equipment_id || !team) {
      return res.status(400).json({ error: 'Subject, equipment, and team required' });
    }
    
    if (type === 'preventive' && !scheduled_date) {
      return res.status(400).json({ error: 'Scheduled date required for preventive maintenance' });
    }
    
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    const now = new Date().toISOString();
    
    database.run(`INSERT INTO maintenance_requests 
            (id, subject, type, equipment_id, team, scheduled_date, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, subject, type, equipment_id, team, scheduled_date || null, now, now],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id, success: true });
      }
    );
  });
  
  // Calendar API endpoint
  app.get('/api/calendar/preventive', (req, res) => {
    const { month, year } = req.query;
    
    if (!month || !year) {
      return res.status(400).json({ error: 'Month and year are required' });
    }
    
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

describe('Calendar Component Unit Tests', () => {
  let testDb;
  let app;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
    app = createTestServer(testDb);
  });

  afterAll(async () => {
    await cleanupTestDatabase(testDb);
  });

  describe('Date Click Functionality', () => {
    test('should handle calendar date clicks for creating preventive requests', async () => {
      // Test that the calendar API accepts date-based queries
      const testDate = new Date('2024-06-15');
      const month = testDate.getMonth() + 1;
      const year = testDate.getFullYear();
      
      const response = await request(app)
        .get(`/api/calendar/preventive?month=${month}&year=${year}`);
      
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body)).toBe(true);
    });

    test('should validate month and year parameters', async () => {
      // Test missing month parameter
      const response1 = await request(app)
        .get('/api/calendar/preventive?year=2024');
      
      expect(response1.status).toBe(400);
      expect(response1.body.error).toContain('Month and year are required');
      
      // Test missing year parameter
      const response2 = await request(app)
        .get('/api/calendar/preventive?month=6');
      
      expect(response2.status).toBe(400);
      expect(response2.body.error).toContain('Month and year are required');
    });

    test('should handle edge case months (January and December)', async () => {
      // Test January (month 1)
      const januaryResponse = await request(app)
        .get('/api/calendar/preventive?month=1&year=2024');
      
      expect(januaryResponse.status).toBe(200);
      expect(Array.isArray(januaryResponse.body)).toBe(true);
      
      // Test December (month 12)
      const decemberResponse = await request(app)
        .get('/api/calendar/preventive?month=12&year=2024');
      
      expect(decemberResponse.status).toBe(200);
      expect(Array.isArray(decemberResponse.body)).toBe(true);
    });
  });

  describe('Monthly Navigation', () => {
    test('should return different results for different months', async () => {
      // Create equipment first
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Navigation Test Equipment',
          serial: 'NAV-TEST-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create requests for different months
      const juneRequest = await request(app)
        .post('/api/requests')
        .send({
          subject: 'June Maintenance',
          type: 'preventive',
          equipment_id: equipmentId,
          team: 'Team A',
          scheduled_date: '2024-06-15'
        });
      
      const julyRequest = await request(app)
        .post('/api/requests')
        .send({
          subject: 'July Maintenance',
          type: 'preventive',
          equipment_id: equipmentId,
          team: 'Team A',
          scheduled_date: '2024-07-15'
        });
      
      expect(juneRequest.status).toBe(200);
      expect(julyRequest.status).toBe(200);
      
      // Query June calendar
      const juneCalendar = await request(app)
        .get('/api/calendar/preventive?month=6&year=2024');
      
      expect(juneCalendar.status).toBe(200);
      const juneEvents = juneCalendar.body;
      
      // Query July calendar
      const julyCalendar = await request(app)
        .get('/api/calendar/preventive?month=7&year=2024');
      
      expect(julyCalendar.status).toBe(200);
      const julyEvents = julyCalendar.body;
      
      // June should contain June request but not July request
      const juneRequestFound = juneEvents.find(req => req.subject === 'June Maintenance');
      const julyRequestInJune = juneEvents.find(req => req.subject === 'July Maintenance');
      
      expect(juneRequestFound).toBeDefined();
      expect(julyRequestInJune).toBeUndefined();
      
      // July should contain July request but not June request
      const julyRequestFound = julyEvents.find(req => req.subject === 'July Maintenance');
      const juneRequestInJuly = julyEvents.find(req => req.subject === 'June Maintenance');
      
      expect(julyRequestFound).toBeDefined();
      expect(juneRequestInJuly).toBeUndefined();
    });

    test('should handle year boundaries correctly', async () => {
      // Test December 2023 vs January 2024
      const dec2023Response = await request(app)
        .get('/api/calendar/preventive?month=12&year=2023');
      
      const jan2024Response = await request(app)
        .get('/api/calendar/preventive?month=1&year=2024');
      
      expect(dec2023Response.status).toBe(200);
      expect(jan2024Response.status).toBe(200);
      
      // Both should return arrays (even if empty)
      expect(Array.isArray(dec2023Response.body)).toBe(true);
      expect(Array.isArray(jan2024Response.body)).toBe(true);
    });
  });

  describe('Preventive Request Display', () => {
    test('should include equipment name in calendar results', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Display Test Equipment',
          serial: 'DISP-TEST-' + Date.now(),
          default_team: 'Team B'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create preventive request
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Display Test Request',
          type: 'preventive',
          equipment_id: equipmentId,
          team: 'Team B',
          scheduled_date: '2024-08-20'
        });
      
      expect(requestResponse.status).toBe(200);
      
      // Query calendar
      const calendarResponse = await request(app)
        .get('/api/calendar/preventive?month=8&year=2024');
      
      expect(calendarResponse.status).toBe(200);
      const events = calendarResponse.body;
      
      const foundEvent = events.find(req => req.subject === 'Display Test Request');
      expect(foundEvent).toBeDefined();
      expect(foundEvent.equipment_name).toBe('Display Test Equipment');
      expect(foundEvent.type).toBe('preventive');
      expect(foundEvent.scheduled_date).toBe('2024-08-20');
    });

    test('should order events by scheduled date', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Order Test Equipment',
          serial: 'ORDER-TEST-' + Date.now(),
          default_team: 'Team C'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create multiple requests for the same month in different order
      const request1 = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Third Request',
          type: 'preventive',
          equipment_id: equipmentId,
          team: 'Team C',
          scheduled_date: '2024-09-25'
        });
      
      const request2 = await request(app)
        .post('/api/requests')
        .send({
          subject: 'First Request',
          type: 'preventive',
          equipment_id: equipmentId,
          team: 'Team C',
          scheduled_date: '2024-09-05'
        });
      
      const request3 = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Second Request',
          type: 'preventive',
          equipment_id: equipmentId,
          team: 'Team C',
          scheduled_date: '2024-09-15'
        });
      
      expect(request1.status).toBe(200);
      expect(request2.status).toBe(200);
      expect(request3.status).toBe(200);
      
      // Query calendar
      const calendarResponse = await request(app)
        .get('/api/calendar/preventive?month=9&year=2024');
      
      expect(calendarResponse.status).toBe(200);
      const events = calendarResponse.body;
      
      // Filter to our test requests
      const testEvents = events.filter(req => 
        req.equipment_name === 'Order Test Equipment'
      );
      
      expect(testEvents.length).toBe(3);
      
      // Should be ordered by scheduled_date
      expect(testEvents[0].subject).toBe('First Request');
      expect(testEvents[1].subject).toBe('Second Request');
      expect(testEvents[2].subject).toBe('Third Request');
    });

    test('should handle empty months gracefully', async () => {
      // Query a month with no events
      const response = await request(app)
        .get('/api/calendar/preventive?month=2&year=2025');
      
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBe(0);
    });
  });
});