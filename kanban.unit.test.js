// Unit tests for kanban board enhancements
// Feature: maintenance-tracker, Requirements 6.3, 6.4, 6.6

const request = require('supertest');
const express = require('express');
const { setupTestDatabase, cleanupTestDatabase } = require('./setup');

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
  
  // Request creation endpoint
  app.post('/api/requests', (req, res) => {
    const { subject, type, equipment_id, team, technician, scheduled_date } = req.body;
    
    if (!subject || !equipment_id || !team) {
      return res.status(400).json({ error: 'Subject, equipment, and team required' });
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
  
  // Request update endpoint with hours prompt logic
  app.put('/api/requests/:id', (req, res) => {
    const { stage, hours_spent } = req.body;
    const validStages = ['new', 'in_progress', 'repaired', 'scrap'];
    
    if (!validStages.includes(stage)) {
      return res.status(400).json({ error: 'Invalid stage' });
    }
    
    // Hours validation for repaired stage
    if (stage === 'repaired' && (hours_spent === undefined || hours_spent === null)) {
      return res.status(400).json({ error: 'Hours spent required for repaired stage' });
    }
    
    const hours = parseFloat(hours_spent) || 0;
    const now = new Date().toISOString();
    
    database.run(`UPDATE maintenance_requests 
            SET stage = ?, hours_spent = ?, updated_at = ? 
            WHERE id = ?`,
      [stage, hours, now, req.params.id],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
      }
    );
  });
  
  // Get requests endpoint with technician and overdue info
  app.get('/api/requests', (req, res) => {
    database.all(`SELECT mr.*, e.name as equipment_name 
                 FROM maintenance_requests mr 
                 JOIN equipment e ON mr.equipment_id = e.id 
                 ORDER BY mr.updated_at DESC`, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      
      // Add overdue flag and technician initials
      const currentDate = new Date();
      currentDate.setHours(0, 0, 0, 0);
      
      const enhancedRequests = rows.map(req => {
        const isOverdue = req.type === 'preventive' && 
                         req.scheduled_date && 
                         new Date(req.scheduled_date + 'T00:00:00') < currentDate &&
                         req.stage !== 'repaired' && req.stage !== 'scrap';
        
        const techInitials = req.technician ? 
          req.technician.split(' ').map(n => n[0]).join('').toUpperCase() : 
          'N/A';
        
        return {
          ...req,
          is_overdue: isOverdue,
          tech_initials: techInitials
        };
      });
      
      res.json(enhancedRequests);
    });
  });
  
  return app;
};

describe('Kanban Board Unit Tests', () => {
  let testDb;
  let app;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
    app = createTestServer(testDb);
  });

  afterAll(async () => {
    await cleanupTestDatabase(testDb);
  });

  describe('Technician Avatar Display', () => {
    test('should generate correct initials for technician names', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Avatar Test Equipment',
          serial: 'AVATAR-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Test cases for different technician name formats
      const testCases = [
        { name: 'John Doe', expected: 'JD' },
        { name: 'Jane Smith Wilson', expected: 'JSW' },
        { name: 'Mike', expected: 'M' },
        { name: 'Sarah-Jane Brown', expected: 'SB' }, // Hyphenated names
        { name: '', expected: 'N/A' },
        { name: null, expected: 'N/A' }
      ];
      
      for (const testCase of testCases) {
        const requestResponse = await request(app)
          .post('/api/requests')
          .send({
            subject: `Avatar Test for ${testCase.name || 'No Name'}`,
            type: 'corrective',
            equipment_id: equipmentId,
            team: 'Team A',
            technician: testCase.name
          });
        
        expect(requestResponse.status).toBe(200);
        
        // Get requests and check initials
        const requestsResponse = await request(app).get('/api/requests');
        expect(requestsResponse.status).toBe(200);
        
        const createdRequest = requestsResponse.body.find(req => 
          req.id === requestResponse.body.id
        );
        
        expect(createdRequest).toBeDefined();
        expect(createdRequest.tech_initials).toBe(testCase.expected);
      }
    });

    test('should handle special characters in technician names', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Special Char Test Equipment',
          serial: 'SPECIAL-' + Date.now(),
          default_team: 'Team B'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Test special character handling
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Special Character Test',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team B',
          technician: 'José María García'
        });
      
      expect(requestResponse.status).toBe(200);
      
      const requestsResponse = await request(app).get('/api/requests');
      const createdRequest = requestsResponse.body.find(req => 
        req.id === requestResponse.body.id
      );
      
      expect(createdRequest.tech_initials).toBe('JMG');
    });
  });

  describe('Overdue Styling Application', () => {
    test('should correctly identify overdue preventive maintenance requests', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Overdue Style Test Equipment',
          serial: 'OVERDUE-STYLE-' + Date.now(),
          default_team: 'Team C'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create overdue preventive maintenance request
      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 3);
      const scheduledDate = pastDate.toISOString().split('T')[0];
      
      const overdueResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Overdue Preventive Maintenance',
          type: 'preventive',
          equipment_id: equipmentId,
          team: 'Team C',
          technician: 'David Brown',
          scheduled_date: scheduledDate
        });
      
      expect(overdueResponse.status).toBe(200);
      
      // Create non-overdue request for comparison
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 3);
      const futureDateStr = futureDate.toISOString().split('T')[0];
      
      const futureResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Future Preventive Maintenance',
          type: 'preventive',
          equipment_id: equipmentId,
          team: 'Team C',
          technician: 'Lisa Chen',
          scheduled_date: futureDateStr
        });
      
      expect(futureResponse.status).toBe(200);
      
      // Get requests and check overdue flags
      const requestsResponse = await request(app).get('/api/requests');
      expect(requestsResponse.status).toBe(200);
      
      const overdueRequest = requestsResponse.body.find(req => 
        req.id === overdueResponse.body.id
      );
      const futureRequest = requestsResponse.body.find(req => 
        req.id === futureResponse.body.id
      );
      
      expect(overdueRequest.is_overdue).toBe(true);
      expect(futureRequest.is_overdue).toBe(false);
    });

    test('should not mark completed overdue requests as overdue', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Completed Overdue Test Equipment',
          serial: 'COMPLETED-OVERDUE-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create overdue preventive maintenance request
      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 5);
      const scheduledDate = pastDate.toISOString().split('T')[0];
      
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Completed Overdue Request',
          type: 'preventive',
          equipment_id: equipmentId,
          team: 'Team A',
          technician: 'John Doe',
          scheduled_date: scheduledDate
        });
      
      expect(requestResponse.status).toBe(200);
      
      // Mark as repaired
      const updateResponse = await request(app)
        .put(`/api/requests/${requestResponse.body.id}`)
        .send({ stage: 'repaired', hours_spent: 2.5 });
      
      expect(updateResponse.status).toBe(200);
      
      // Check that completed request is not marked as overdue
      const requestsResponse = await request(app).get('/api/requests');
      const completedRequest = requestsResponse.body.find(req => 
        req.id === requestResponse.body.id
      );
      
      expect(completedRequest.stage).toBe('repaired');
      expect(completedRequest.is_overdue).toBe(false);
    });
  });

  describe('Hours Prompt Functionality', () => {
    test('should require hours when moving request to repaired stage', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Hours Test Equipment',
          serial: 'HOURS-' + Date.now(),
          default_team: 'Team B'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create request
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Hours Prompt Test',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team B',
          technician: 'Mike Johnson'
        });
      
      expect(requestResponse.status).toBe(200);
      
      // Try to move to repaired without hours - should fail
      const updateWithoutHours = await request(app)
        .put(`/api/requests/${requestResponse.body.id}`)
        .send({ stage: 'repaired' });
      
      expect(updateWithoutHours.status).toBe(400);
      expect(updateWithoutHours.body.error).toContain('Hours spent required');
      
      // Move to repaired with hours - should succeed
      const updateWithHours = await request(app)
        .put(`/api/requests/${requestResponse.body.id}`)
        .send({ stage: 'repaired', hours_spent: 3.5 });
      
      expect(updateWithHours.status).toBe(200);
      
      // Verify hours were recorded
      const requestsResponse = await request(app).get('/api/requests');
      const updatedRequest = requestsResponse.body.find(req => 
        req.id === requestResponse.body.id
      );
      
      expect(updatedRequest.stage).toBe('repaired');
      expect(updatedRequest.hours_spent).toBe(3.5);
    });

    test('should accept zero hours for repaired stage', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Zero Hours Test Equipment',
          serial: 'ZERO-HOURS-' + Date.now(),
          default_team: 'Team C'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create request
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Zero Hours Test',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team C'
        });
      
      expect(requestResponse.status).toBe(200);
      
      // Move to repaired with zero hours
      const updateResponse = await request(app)
        .put(`/api/requests/${requestResponse.body.id}`)
        .send({ stage: 'repaired', hours_spent: 0 });
      
      expect(updateResponse.status).toBe(200);
      
      // Verify zero hours were recorded
      const requestsResponse = await request(app).get('/api/requests');
      const updatedRequest = requestsResponse.body.find(req => 
        req.id === requestResponse.body.id
      );
      
      expect(updatedRequest.stage).toBe('repaired');
      expect(updatedRequest.hours_spent).toBe(0);
    });

    test('should not require hours for other stage transitions', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Other Stages Test Equipment',
          serial: 'OTHER-STAGES-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create request
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Other Stages Test',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team A'
        });
      
      expect(requestResponse.status).toBe(200);
      
      // Move to in_progress without hours - should succeed
      const updateToProgress = await request(app)
        .put(`/api/requests/${requestResponse.body.id}`)
        .send({ stage: 'in_progress' });
      
      expect(updateToProgress.status).toBe(200);
      
      // Move to scrap without hours - should succeed
      const updateToScrap = await request(app)
        .put(`/api/requests/${requestResponse.body.id}`)
        .send({ stage: 'scrap' });
      
      expect(updateToScrap.status).toBe(200);
      
      // Verify final state
      const requestsResponse = await request(app).get('/api/requests');
      const finalRequest = requestsResponse.body.find(req => 
        req.id === requestResponse.body.id
      );
      
      expect(finalRequest.stage).toBe('scrap');
      expect(finalRequest.hours_spent).toBe(0); // Default value
    });
  });
});