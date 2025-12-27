// Property-based tests for smart button functionality
// Feature: maintenance-tracker, Property 9: Smart Button Display Logic
// Feature: maintenance-tracker, Property 8: Open Request Count Accuracy

const fc = require('fast-check');
const request = require('supertest');
const express = require('express');
const { setupTestDatabase, cleanupTestDatabase } = require('./setup');
const { equipmentGen, maintenanceRequestGen } = require('./generators');

const createTestServer = (database) => {
  const app = express();
  app.use(express.json());
  
  // Equipment endpoints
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
  
  app.get('/api/equipment', (req, res) => {
    database.all('SELECT * FROM equipment ORDER BY created_at DESC', (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });
  
  // Request endpoints
  app.post('/api/requests', async (req, res) => {
    const { subject, type, equipment_id, team } = req.body;
    if (!subject || !equipment_id || !team) {
      return res.status(400).json({ error: 'Subject, equipment, and team required' });
    }
    
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    const now = new Date().toISOString();
    
    database.run(`INSERT INTO maintenance_requests 
            (id, subject, type, equipment_id, team, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, subject, type, equipment_id, team, now, now],
      async function(err) {
        if (err) return res.status(500).json({ error: err.message });
        await updateEquipmentOpenCounts();
        res.json({ id, success: true });
      }
    );
  });
  
  app.put('/api/requests/:id', async (req, res) => {
    const { stage } = req.body;
    const now = new Date().toISOString();
    
    database.run('UPDATE maintenance_requests SET stage = ?, updated_at = ? WHERE id = ?',
      [stage, now, req.params.id],
      async function(err) {
        if (err) return res.status(500).json({ error: err.message });
        await updateEquipmentOpenCounts();
        res.json({ success: true });
      }
    );
  });
  
  function updateEquipmentOpenCounts() {
    return new Promise((resolve) => {
      database.all(`SELECT mr.equipment_id 
              FROM maintenance_requests mr 
              WHERE mr.stage IN ('new', 'in_progress')`, 
        (err, openRequests) => {
          if (err) return resolve();
          
          const openCountMap = {};
          openRequests.forEach(req => {
            openCountMap[req.equipment_id] = (openCountMap[req.equipment_id] || 0) + 1;
          });
          
          database.all('SELECT id FROM equipment', (err, equipments) => {
            if (err) return resolve();
            
            let completed = 0;
            const total = equipments.length;
            
            if (total === 0) return resolve();
            
            equipments.forEach(equip => {
              const count = openCountMap[equip.id] || 0;
              database.run('UPDATE equipment SET open_requests = ? WHERE id = ?', [count, equip.id], () => {
                completed++;
                if (completed === total) resolve();
              });
            });
          });
        }
      );
    });
  }
  
  return app;
};

describe('Smart Button Properties', () => {
  let testDb;
  let app;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
    app = createTestServer(testDb);
  });

  afterAll(async () => {
    await cleanupTestDatabase(testDb);
  });

  describe('Property 9: Smart Button Display Logic', () => {
    test('should display smart button if and only if equipment has open requests', async () => {
      // **Feature: maintenance-tracker, Property 9: Smart Button Display Logic**
      
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 20 }).filter(s => s.trim().length >= 3),
          fc.string({ minLength: 5, maxLength: 15 }).map(s => s.replace(/[^a-zA-Z0-9]/g, 'X')),
          fc.oneof(fc.constant('Team A'), fc.constant('Team B'), fc.constant('Team C')),
          fc.integer({ min: 0, max: 3 }),
          async (name, serial, team, requestCount) => {
            const uniqueSerial = serial + '-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
            
            // Create equipment
            const equipResponse = await request(app)
              .post('/api/equipment')
              .send({
                name: name.trim(),
                serial: uniqueSerial,
                default_team: team
              });
            
            expect(equipResponse.status).toBe(200);
            const equipmentId = equipResponse.body.id;
            
            // Create specified number of open requests
            for (let i = 0; i < requestCount; i++) {
              await request(app)
                .post('/api/requests')
                .send({
                  subject: `Test Request ${i + 1}`,
                  type: 'corrective',
                  equipment_id: equipmentId,
                  team: team
                });
            }
            
            // Wait for count update
            await new Promise(resolve => setTimeout(resolve, 100));
            
            // Get equipment with updated counts
            const equipListResponse = await request(app).get('/api/equipment');
            expect(equipListResponse.status).toBe(200);
            
            const equipment = equipListResponse.body.find(eq => eq.id === equipmentId);
            expect(equipment).toBeDefined();
            
            // Smart button logic: show if open_requests > 0, hide if open_requests = 0
            if (requestCount > 0) {
              expect(equipment.open_requests).toBeGreaterThan(0);
            } else {
              expect(equipment.open_requests).toBe(0);
            }
          }
        ),
        { numRuns: 5, timeout: 15000 }
      );
    });
  });

  describe('Property 8: Open Request Count Accuracy', () => {
    test('should maintain accurate count of open requests for each equipment', async () => {
      // **Feature: maintenance-tracker, Property 8: Open Request Count Accuracy**
      
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 20 }).filter(s => s.trim().length >= 3),
          fc.string({ minLength: 5, maxLength: 15 }).map(s => s.replace(/[^a-zA-Z0-9]/g, 'Y')),
          fc.oneof(fc.constant('Team A'), fc.constant('Team B'), fc.constant('Team C')),
          fc.array(fc.oneof(fc.constant('new'), fc.constant('in_progress'), fc.constant('repaired'), fc.constant('scrap')), { minLength: 0, maxLength: 4 }),
          async (name, serial, team, requestStages) => {
            const uniqueSerial = serial + '-count-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
            
            // Create equipment
            const equipResponse = await request(app)
              .post('/api/equipment')
              .send({
                name: name.trim(),
                serial: uniqueSerial,
                default_team: team
              });
            
            expect(equipResponse.status).toBe(200);
            const equipmentId = equipResponse.body.id;
            
            // Create requests with different stages
            const requestIds = [];
            for (let i = 0; i < requestStages.length; i++) {
              const reqResponse = await request(app)
                .post('/api/requests')
                .send({
                  subject: `Count Test Request ${i + 1}`,
                  type: 'corrective',
                  equipment_id: equipmentId,
                  team: team
                });
              
              expect(reqResponse.status).toBe(200);
              requestIds.push(reqResponse.body.id);
            }
            
            // Update request stages
            for (let i = 0; i < requestIds.length; i++) {
              if (requestStages[i] !== 'new') {
                await request(app)
                  .put(`/api/requests/${requestIds[i]}`)
                  .send({ stage: requestStages[i] });
              }
            }
            
            // Wait for count update
            await new Promise(resolve => setTimeout(resolve, 100));
            
            // Get equipment with updated counts
            const equipListResponse = await request(app).get('/api/equipment');
            expect(equipListResponse.status).toBe(200);
            
            const equipment = equipListResponse.body.find(eq => eq.id === equipmentId);
            expect(equipment).toBeDefined();
            
            // Count expected open requests (new + in_progress)
            const expectedOpenCount = requestStages.filter(stage => 
              stage === 'new' || stage === 'in_progress'
            ).length;
            
            expect(equipment.open_requests).toBe(expectedOpenCount);
          }
        ),
        { numRuns: 5, timeout: 20000 }
      );
    });

    test('should update counts when request statuses change', async () => {
      // Create equipment
      const equipResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Status Change Test Equipment',
          serial: 'STATUS-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipResponse.status).toBe(200);
      const equipmentId = equipResponse.body.id;
      
      // Create multiple requests
      const request1 = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Request 1',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team A'
        });
      
      const request2 = await request(app)
        .post('/api/requests')
        .send({
          subject: 'Request 2',
          type: 'corrective',
          equipment_id: equipmentId,
          team: 'Team A'
        });
      
      expect(request1.status).toBe(200);
      expect(request2.status).toBe(200);
      
      // Check initial count (should be 2)
      let equipListResponse = await request(app).get('/api/equipment');
      let equipment = equipListResponse.body.find(eq => eq.id === equipmentId);
      expect(equipment.open_requests).toBe(2);
      
      // Move one request to repaired
      await request(app)
        .put(`/api/requests/${request1.body.id}`)
        .send({ stage: 'repaired' });
      
      // Check updated count (should be 1)
      equipListResponse = await request(app).get('/api/equipment');
      equipment = equipListResponse.body.find(eq => eq.id === equipmentId);
      expect(equipment.open_requests).toBe(1);
      
      // Move second request to scrap
      await request(app)
        .put(`/api/requests/${request2.body.id}`)
        .send({ stage: 'scrap' });
      
      // Check final count (should be 0)
      equipListResponse = await request(app).get('/api/equipment');
      equipment = equipListResponse.body.find(eq => eq.id === equipmentId);
      expect(equipment.open_requests).toBe(0);
    });
  });
});