// Property-based tests for request lifecycle and workflow validation
// Feature: maintenance-tracker, Property 3: Request Auto-fill Accuracy
// Feature: maintenance-tracker, Property 4: Request Stage Workflow Validation
// Feature: maintenance-tracker, Property 5: Scrap Cascade Logic

const fc = require('fast-check');
const request = require('supertest');
const express = require('express');
const { setupTestDatabase, cleanupTestDatabase } = require('./setup');
const { 
  equipmentGen,
  maintenanceRequestGen,
  requestSubjectGen,
  teamNameGen,
  technicianGen
} = require('./generators');

const createTestServer = (database) => {
  const app = express();
  app.use(express.json());
  
  // Equipment creation endpoint
  app.post('/api/equipment', (req, res) => {
    const { name, serial, default_team, default_tech } = req.body;
    if (!name || !serial || !default_team) {
      return res.status(400).json({ error: 'Name, serial, and team are required' });
    }
    
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    const created_at = new Date().toISOString();
    
    database.run(`INSERT INTO equipment 
            (id, name, serial, default_team, default_tech, status, open_requests, created_at)
            VALUES (?, ?, ?, ?, ?, 'active', 0, ?)`,
      [id, name, serial, default_team, default_tech, created_at],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id, success: true });
      }
    );
  });
  
  // Get equipment endpoint for auto-fill testing
  app.get('/api/equipment/:id', (req, res) => {
    database.get('SELECT * FROM equipment WHERE id = ?', [req.params.id], (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!row) return res.status(404).json({ error: 'Equipment not found' });
      res.json(row);
    });
  });
  
  // Request creation endpoint with auto-fill logic
  app.post('/api/requests', (req, res) => {
    const { subject, type, equipment_id, team, technician, scheduled_date } = req.body;
    
    if (!subject || !equipment_id) {
      return res.status(400).json({ error: 'Subject and equipment required' });
    }
    
    // Get equipment details for auto-fill validation
    database.get('SELECT * FROM equipment WHERE id = ?', [equipment_id], (err, equipment) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!equipment || equipment.status === 'scrapped') {
        return res.status(400).json({ error: 'Equipment not found or scrapped' });
      }
      
      // Auto-fill team and technician if not provided
      const finalTeam = team || equipment.default_team;
      const finalTechnician = technician || equipment.default_tech;
      
      // Validate auto-filled values match equipment defaults
      if (!team && finalTeam !== equipment.default_team) {
        return res.status(400).json({ error: 'Auto-fill team mismatch' });
      }
      
      if (!technician && equipment.default_tech && finalTechnician !== equipment.default_tech) {
        return res.status(400).json({ error: 'Auto-fill technician mismatch' });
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
        [id, subject, type, equipment_id, finalTeam, finalTechnician, scheduled_date || null, now, now],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ 
            id, 
            success: true,
            auto_filled: {
              team: !team ? finalTeam : null,
              technician: !technician ? finalTechnician : null
            }
          });
        }
      );
    });
  });
  
  // Request update endpoint with workflow validation
  app.put('/api/requests/:id', (req, res) => {
    const { stage, hours_spent } = req.body;
    const validStages = ['new', 'in_progress', 'repaired', 'scrap'];
    
    if (!validStages.includes(stage)) {
      return res.status(400).json({ error: 'Invalid stage' });
    }
    
    // Get current request state
    database.get('SELECT * FROM maintenance_requests WHERE id = ?', [req.params.id], (err, currentRequest) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!currentRequest) return res.status(404).json({ error: 'Request not found' });
      
      // Workflow validation - prevent invalid transitions
      const invalidTransitions = [
        { from: 'repaired', to: 'new', error: 'Cannot move repaired request back to new' },
        { from: 'repaired', to: 'in_progress', error: 'Cannot move repaired request back to in progress' },
        { from: 'scrap', to: 'new', error: 'Cannot move scrapped request back to new' },
        { from: 'scrap', to: 'in_progress', error: 'Cannot move scrapped request back to in progress' },
        { from: 'scrap', to: 'repaired', error: 'Cannot move scrapped request to repaired' }
      ];
      
      const invalidTransition = invalidTransitions.find(t => 
        t.from === currentRequest.stage && t.to === stage
      );
      
      if (invalidTransition) {
        return res.status(400).json({ error: invalidTransition.error });
      }
      
      // SCRAP CASCADE LOGIC - Critical workflow enforcement
      if (stage === 'scrap') {
        database.run('UPDATE equipment SET status = "scrapped", open_requests = 0 WHERE id = ?',
          [currentRequest.equipment_id], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            completeStageTransition(currentRequest.id, stage, 0);
          }
        );
      } else {
        const hours = parseFloat(hours_spent) || 0;
        completeStageTransition(currentRequest.id, stage, hours);
      }
    });
    
    function completeStageTransition(requestId, stage, hoursSpent) {
      const now = new Date().toISOString();
      database.run(`UPDATE maintenance_requests 
              SET stage = ?, hours_spent = ?, updated_at = ? 
              WHERE id = ?`,
        [stage, hoursSpent, now, requestId],
        (err) => {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ success: true });
        }
      );
    }
  });
  
  // Get requests endpoint
  app.get('/api/requests', (req, res) => {
    database.all(`SELECT mr.*, e.name as equipment_name, e.status as equipment_status
                 FROM maintenance_requests mr 
                 JOIN equipment e ON mr.equipment_id = e.id 
                 ORDER BY mr.updated_at DESC`, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });
  
  return app;
};

describe('Request Lifecycle and Workflow Properties', () => {
  let testDb;
  let app;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
    app = createTestServer(testDb);
  });

  afterAll(async () => {
    await cleanupTestDatabase(testDb);
  });

  describe('Property 3: Request Auto-fill Accuracy', () => {
    test('should auto-fill team and technician from equipment defaults when not provided', async () => {
      // **Feature: maintenance-tracker, Property 3: Request Auto-fill Accuracy**
      
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 20 }).filter(s => s.trim().length >= 3),
          fc.string({ minLength: 5, maxLength: 15 }).map(s => s.replace(/[^a-zA-Z0-9]/g, 'X')),
          teamNameGen(),
          fc.option(technicianGen()),
          requestSubjectGen(),
          async (name, serial, defaultTeam, defaultTech, subject) => {
            const uniqueSerial = serial + '-autofill-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
            
            // Create equipment with defaults
            const equipmentResponse = await request(app)
              .post('/api/equipment')
              .send({
                name: name.trim(),
                serial: uniqueSerial,
                default_team: defaultTeam,
                default_tech: defaultTech
              });
            
            expect(equipmentResponse.status).toBe(200);
            const equipmentId = equipmentResponse.body.id;
            
            // Create request without specifying team/technician (should auto-fill)
            const requestResponse = await request(app)
              .post('/api/requests')
              .send({
                subject: subject,
                type: 'corrective',
                equipment_id: equipmentId
                // No team or technician specified
              });
            
            expect(requestResponse.status).toBe(200);
            expect(requestResponse.body.auto_filled.team).toBe(defaultTeam);
            if (defaultTech) {
              expect(requestResponse.body.auto_filled.technician).toBe(defaultTech);
            }
            
            // Verify the request was created with auto-filled values
            const requestsResponse = await request(app).get('/api/requests');
            const createdRequest = requestsResponse.body.find(req => 
              req.id === requestResponse.body.id
            );
            
            expect(createdRequest.team).toBe(defaultTeam);
            if (defaultTech) {
              expect(createdRequest.technician).toBe(defaultTech);
            }
          }
        ),
        { numRuns: 5, timeout: 15000 }
      );
    });

    test('should preserve explicitly provided team and technician values', async () => {
      // Create equipment with defaults
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Explicit Values Test Equipment',
          serial: 'EXPLICIT-' + Date.now(),
          default_team: 'Team A',
          default_tech: 'John Doe'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      await fc.assert(
        fc.asyncProperty(
          requestSubjectGen(),
          teamNameGen(),
          technicianGen(),
          async (subject, explicitTeam, explicitTech) => {
            // Create request with explicit team/technician (should not auto-fill)
            const requestResponse = await request(app)
              .post('/api/requests')
              .send({
                subject: subject,
                type: 'corrective',
                equipment_id: equipmentId,
                team: explicitTeam,
                technician: explicitTech
              });
            
            expect(requestResponse.status).toBe(200);
            expect(requestResponse.body.auto_filled.team).toBeNull();
            expect(requestResponse.body.auto_filled.technician).toBeNull();
            
            // Verify the request was created with explicit values
            const requestsResponse = await request(app).get('/api/requests');
            const createdRequest = requestsResponse.body.find(req => 
              req.id === requestResponse.body.id
            );
            
            expect(createdRequest.team).toBe(explicitTeam);
            expect(createdRequest.technician).toBe(explicitTech);
          }
        ),
        { numRuns: 5, timeout: 10000 }
      );
    });
  });

  describe('Property 4: Request Stage Workflow Validation', () => {
    test('should prevent invalid backward stage transitions', async () => {
      // **Feature: maintenance-tracker, Property 4: Request Stage Workflow Validation**
      
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Workflow Test Equipment',
          serial: 'WORKFLOW-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create request
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Workflow Validation Test',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team A'
        });
      
      expect(requestResponse.status).toBe(200);
      const requestId = requestResponse.body.id;
      
      // Move to repaired
      const moveToRepaired = await request(app)
        .put(`/api/requests/${requestId}`)
        .send({ stage: 'repaired', hours_spent: 2.0 });
      
      expect(moveToRepaired.status).toBe(200);
      
      // Try invalid transitions from repaired
      const invalidTransitions = [
        { stage: 'new', error: 'Cannot move repaired request back to new' },
        { stage: 'in_progress', error: 'Cannot move repaired request back to in progress' }
      ];
      
      for (const transition of invalidTransitions) {
        const response = await request(app)
          .put(`/api/requests/${requestId}`)
          .send({ stage: transition.stage });
        
        expect(response.status).toBe(400);
        expect(response.body.error).toContain(transition.error);
      }
    });

    test('should prevent any transitions from scrap stage', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Scrap Workflow Test Equipment',
          serial: 'SCRAP-WORKFLOW-' + Date.now(),
          default_team: 'Team B'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create request
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Scrap Workflow Test',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team B'
        });
      
      expect(requestResponse.status).toBe(200);
      const requestId = requestResponse.body.id;
      
      // Move to scrap
      const moveToScrap = await request(app)
        .put(`/api/requests/${requestId}`)
        .send({ stage: 'scrap' });
      
      expect(moveToScrap.status).toBe(200);
      
      // Try invalid transitions from scrap
      const invalidTransitions = ['new', 'in_progress', 'repaired'];
      
      for (const stage of invalidTransitions) {
        const response = await request(app)
          .put(`/api/requests/${requestId}`)
          .send({ stage: stage });
        
        expect(response.status).toBe(400);
        expect(response.body.error).toContain('Cannot move scrapped request');
      }
    });

    test('should allow valid forward stage transitions', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Valid Transitions Test Equipment',
          serial: 'VALID-TRANS-' + Date.now(),
          default_team: 'Team C'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create request
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Valid Transitions Test',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team C'
        });
      
      expect(requestResponse.status).toBe(200);
      const requestId = requestResponse.body.id;
      
      // Valid transition: new -> in_progress
      const moveToProgress = await request(app)
        .put(`/api/requests/${requestId}`)
        .send({ stage: 'in_progress' });
      
      expect(moveToProgress.status).toBe(200);
      
      // Valid transition: in_progress -> repaired
      const moveToRepaired = await request(app)
        .put(`/api/requests/${requestId}`)
        .send({ stage: 'repaired', hours_spent: 1.5 });
      
      expect(moveToRepaired.status).toBe(200);
      
      // Verify final state
      const requestsResponse = await request(app).get('/api/requests');
      const finalRequest = requestsResponse.body.find(req => req.id === requestId);
      
      expect(finalRequest.stage).toBe('repaired');
      expect(finalRequest.hours_spent).toBe(1.5);
    });
  });

  describe('Property 5: Scrap Cascade Logic', () => {
    test('should mark equipment as scrapped when request is moved to scrap stage', async () => {
      // **Feature: maintenance-tracker, Property 5: Scrap Cascade Logic**
      
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 20 }).filter(s => s.trim().length >= 3),
          fc.string({ minLength: 5, maxLength: 15 }).map(s => s.replace(/[^a-zA-Z0-9]/g, 'S')),
          teamNameGen(),
          requestSubjectGen(),
          async (name, serial, team, subject) => {
            const uniqueSerial = serial + '-scrap-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
            
            // Create equipment
            const equipmentResponse = await request(app)
              .post('/api/equipment')
              .send({
                name: name.trim(),
                serial: uniqueSerial,
                default_team: team
              });
            
            expect(equipmentResponse.status).toBe(200);
            const equipmentId = equipmentResponse.body.id;
            
            // Create request
            const requestResponse = await request(app)
              .post('/api/requests')
              .send({
                subject: subject,
                type: 'corrective',
                equipment_id: equipmentId,
                team: team
              });
            
            expect(requestResponse.status).toBe(200);
            const requestId = requestResponse.body.id;
            
            // Move request to scrap
            const scrapResponse = await request(app)
              .put(`/api/requests/${requestId}`)
              .send({ stage: 'scrap' });
            
            expect(scrapResponse.status).toBe(200);
            
            // Verify equipment is marked as scrapped
            const equipmentCheckResponse = await request(app)
              .get(`/api/equipment/${equipmentId}`);
            
            expect(equipmentCheckResponse.status).toBe(200);
            expect(equipmentCheckResponse.body.status).toBe('scrapped');
            expect(equipmentCheckResponse.body.open_requests).toBe(0);
            
            // Verify request is in scrap stage
            const requestsResponse = await request(app).get('/api/requests');
            const scrappedRequest = requestsResponse.body.find(req => req.id === requestId);
            
            expect(scrappedRequest.stage).toBe('scrap');
            expect(scrappedRequest.equipment_status).toBe('scrapped');
          }
        ),
        { numRuns: 5, timeout: 15000 }
      );
    });

    test('should prevent creating new requests for scrapped equipment', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Scrap Prevention Test Equipment',
          serial: 'SCRAP-PREV-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create and scrap a request
      const requestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Initial Request',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team A'
        });
      
      expect(requestResponse.status).toBe(200);
      
      await request(app)
        .put(`/api/requests/${requestResponse.body.id}`)
        .send({ stage: 'scrap' });
      
      // Try to create new request for scrapped equipment
      const newRequestResponse = await request(app)
        .post('/api/requests')
        .send({
          subject: 'New Request for Scrapped Equipment',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team A'
        });
      
      expect(newRequestResponse.status).toBe(400);
      expect(newRequestResponse.body.error).toContain('scrapped');
    });
  });
});