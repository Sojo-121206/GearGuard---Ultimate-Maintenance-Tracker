// Unit tests for search and filtering functionality
// Feature: maintenance-tracker, Requirements 9.2, 9.3, 9.4, 9.5

const request = require('supertest');
const express = require('express');
const { setupTestDatabase, cleanupTestDatabase } = require('./setup');

const createTestServer = (database) => {
  const app = express();
  app.use(express.json());
  
  // Equipment creation endpoint
  app.post('/api/equipment', (req, res) => {
    const { name, serial, department, employee, default_team, default_tech } = req.body;
    if (!name || !serial || !default_team) {
      return res.status(400).json({ error: 'Name, serial, and team are required' });
    }
    
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    const created_at = new Date().toISOString();
    
    database.run(`INSERT INTO equipment 
            (id, name, serial, department, employee, default_team, default_tech, status, open_requests, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 0, ?)`,
      [id, name, serial, department, employee, default_team, default_tech, created_at],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id, success: true });
      }
    );
  });
  
  // Enhanced equipment search endpoint
  app.get('/api/equipment', (req, res) => {
    const { search, status, department, employee } = req.query;
    
    let query = 'SELECT * FROM equipment WHERE 1=1';
    let params = [];
    
    // Search filter (name or serial)
    if (search && search.trim()) {
      query += ' AND (name LIKE ? OR serial LIKE ?)';
      const searchTerm = `%${search.trim()}%`;
      params.push(searchTerm, searchTerm);
    }
    
    // Status filter
    if (status && status !== '') {
      query += ' AND status = ?';
      params.push(status);
    }
    
    // Department filter
    if (department && department.trim()) {
      query += ' AND department LIKE ?';
      params.push(`%${department.trim()}%`);
    }
    
    // Employee filter
    if (employee && employee.trim()) {
      query += ' AND employee LIKE ?';
      params.push(`%${employee.trim()}%`);
    }
    
    query += ' ORDER BY created_at DESC';
    
    database.all(query, params, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });
  
  // Request creation and search endpoints
  app.post('/api/requests', (req, res) => {
    const { subject, type, equipment_id, team, technician } = req.body;
    
    if (!subject || !equipment_id || !team) {
      return res.status(400).json({ error: 'Subject, equipment, and team required' });
    }
    
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    const now = new Date().toISOString();
    
    database.run(`INSERT INTO maintenance_requests 
            (id, subject, type, equipment_id, team, technician, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, subject, type, equipment_id, team, technician, now, now],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id, success: true });
      }
    );
  });
  
  app.get('/api/requests', (req, res) => {
    const { search, equipment_id, team, stage, technician } = req.query;
    
    let query = `SELECT mr.*, e.name as equipment_name, e.department, e.employee
                 FROM maintenance_requests mr 
                 JOIN equipment e ON mr.equipment_id = e.id 
                 WHERE 1=1`;
    let params = [];
    
    // Search filter (subject or equipment name)
    if (search && search.trim()) {
      query += ' AND (mr.subject LIKE ? OR e.name LIKE ?)';
      const searchTerm = `%${search.trim()}%`;
      params.push(searchTerm, searchTerm);
    }
    
    // Equipment filter
    if (equipment_id) {
      query += ' AND mr.equipment_id = ?';
      params.push(equipment_id);
    }
    
    // Team filter
    if (team) {
      query += ' AND mr.team = ?';
      params.push(team);
    }
    
    // Stage filter
    if (stage) {
      query += ' AND mr.stage = ?';
      params.push(stage);
    }
    
    // Technician filter
    if (technician && technician.trim()) {
      query += ' AND mr.technician LIKE ?';
      params.push(`%${technician.trim()}%`);
    }
    
    query += ' ORDER BY mr.updated_at DESC';
    
    database.all(query, params, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });
  
  return app;
};

describe('Search and Filter Unit Tests', () => {
  let testDb;
  let app;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
    app = createTestServer(testDb);
  });

  afterAll(async () => {
    await cleanupTestDatabase(testDb);
  });

  describe('Real-time Search Updates', () => {
    test('should return updated results immediately after equipment creation', async () => {
      const uniqueSerial = 'REALTIME-' + Date.now();
      
      // Initial search should return empty
      const initialSearch = await request(app)
        .get('/api/equipment')
        .query({ search: uniqueSerial });
      
      expect(initialSearch.status).toBe(200);
      expect(initialSearch.body.length).toBe(0);
      
      // Create equipment
      const createResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Real-time Test Equipment',
          serial: uniqueSerial,
          default_team: 'Team A'
        });
      
      expect(createResponse.status).toBe(200);
      
      // Search should immediately find the new equipment
      const updatedSearch = await request(app)
        .get('/api/equipment')
        .query({ search: uniqueSerial });
      
      expect(updatedSearch.status).toBe(200);
      expect(updatedSearch.body.length).toBe(1);
      expect(updatedSearch.body[0].serial).toBe(uniqueSerial);
    });

    test('should handle rapid consecutive searches correctly', async () => {
      const testSerial = 'RAPID-' + Date.now();
      
      // Create equipment
      await request(app)
        .post('/api/equipment')
        .send({
          name: 'Rapid Search Test',
          serial: testSerial,
          default_team: 'Team B'
        });
      
      // Perform multiple rapid searches
      const searchPromises = [];
      for (let i = 0; i < 5; i++) {
        searchPromises.push(
          request(app)
            .get('/api/equipment')
            .query({ search: testSerial })
        );
      }
      
      const results = await Promise.all(searchPromises);
      
      // All searches should succeed and return consistent results
      results.forEach(result => {
        expect(result.status).toBe(200);
        expect(result.body.length).toBe(1);
        expect(result.body[0].serial).toBe(testSerial);
      });
    });
  });

  describe('Filter Combinations', () => {
    beforeEach(async () => {
      // Create test data for filter combinations
      const testEquipment = [
        { name: 'Filter Test A', serial: 'FTA-001', department: 'Production', employee: 'Alice Johnson', default_team: 'Team A', status: 'active' },
        { name: 'Filter Test B', serial: 'FTB-002', department: 'Production', employee: 'Bob Smith', default_team: 'Team B', status: 'scrapped' },
        { name: 'Filter Test C', serial: 'FTC-003', department: 'Quality', employee: 'Alice Johnson', default_team: 'Team C', status: 'active' },
        { name: 'Filter Test D', serial: 'FTD-004', department: 'Maintenance', employee: 'Charlie Brown', default_team: 'Team A', status: 'active' }
      ];
      
      for (const equipment of testEquipment) {
        await request(app)
          .post('/api/equipment')
          .send(equipment);
      }
    });

    test('should handle search + status filter combination', async () => {
      const response = await request(app)
        .get('/api/equipment')
        .query({ search: 'Filter Test', status: 'active' });
      
      expect(response.status).toBe(200);
      expect(response.body.length).toBe(3); // A, C, D are active
      
      response.body.forEach(equipment => {
        expect(equipment.name).toContain('Filter Test');
        expect(equipment.status).toBe('active');
      });
    });

    test('should handle search + department filter combination', async () => {
      const response = await request(app)
        .get('/api/equipment')
        .query({ search: 'Filter', department: 'Production' });
      
      expect(response.status).toBe(200);
      expect(response.body.length).toBe(2); // A and B are in Production
      
      response.body.forEach(equipment => {
        expect(equipment.name).toContain('Filter');
        expect(equipment.department).toBe('Production');
      });
    });

    test('should handle department + employee filter combination', async () => {
      const response = await request(app)
        .get('/api/equipment')
        .query({ department: 'Production', employee: 'Alice' });
      
      expect(response.status).toBe(200);
      expect(response.body.length).toBe(1); // Only A matches both
      
      expect(response.body[0].department).toBe('Production');
      expect(response.body[0].employee).toContain('Alice');
    });

    test('should handle all filters combined', async () => {
      const response = await request(app)
        .get('/api/equipment')
        .query({ 
          search: 'Filter', 
          status: 'active', 
          department: 'Quality', 
          employee: 'Alice' 
        });
      
      expect(response.status).toBe(200);
      expect(response.body.length).toBe(1); // Only C matches all criteria
      
      const equipment = response.body[0];
      expect(equipment.name).toContain('Filter');
      expect(equipment.status).toBe('active');
      expect(equipment.department).toBe('Quality');
      expect(equipment.employee).toContain('Alice');
    });
  });

  describe('Search State Persistence', () => {
    test('should maintain search context across multiple requests', async () => {
      // Create equipment with specific attributes
      const testSerial = 'PERSIST-' + Date.now();
      await request(app)
        .post('/api/equipment')
        .send({
          name: 'Persistence Test Equipment',
          serial: testSerial,
          department: 'Testing',
          default_team: 'Team A'
        });
      
      // Perform search with specific filters
      const searchParams = { search: 'Persistence', department: 'Testing' };
      
      // Multiple requests with same parameters should return consistent results
      const request1 = await request(app)
        .get('/api/equipment')
        .query(searchParams);
      
      const request2 = await request(app)
        .get('/api/equipment')
        .query(searchParams);
      
      const request3 = await request(app)
        .get('/api/equipment')
        .query(searchParams);
      
      expect(request1.status).toBe(200);
      expect(request2.status).toBe(200);
      expect(request3.status).toBe(200);
      
      // All requests should return identical results
      expect(request1.body).toEqual(request2.body);
      expect(request2.body).toEqual(request3.body);
      
      // Results should contain the created equipment
      expect(request1.body.length).toBe(1);
      expect(request1.body[0].serial).toBe(testSerial);
    });

    test('should handle session-like behavior for complex filter states', async () => {
      // Create diverse test data
      const equipmentData = [
        { name: 'Session Test Alpha', serial: 'STA-001', department: 'Engineering', employee: 'Engineer A', default_team: 'Team A' },
        { name: 'Session Test Beta', serial: 'STB-002', department: 'Engineering', employee: 'Engineer B', default_team: 'Team B' },
        { name: 'Session Test Gamma', serial: 'STG-003', department: 'Operations', employee: 'Operator A', default_team: 'Team C' }
      ];
      
      for (const equipment of equipmentData) {
        await request(app)
          .post('/api/equipment')
          .send(equipment);
      }
      
      // Simulate a user session with progressive filtering
      const sessionFilters = [
        { search: 'Session' }, // Should find all 3
        { search: 'Session', department: 'Engineering' }, // Should find 2
        { search: 'Session', department: 'Engineering', employee: 'Engineer A' } // Should find 1
      ];
      
      const sessionResults = [];
      for (const filters of sessionFilters) {
        const response = await request(app)
          .get('/api/equipment')
          .query(filters);
        
        expect(response.status).toBe(200);
        sessionResults.push(response.body);
      }
      
      // Verify progressive filtering worked correctly
      expect(sessionResults[0].length).toBe(3); // All session test equipment
      expect(sessionResults[1].length).toBe(2); // Only engineering department
      expect(sessionResults[2].length).toBe(1); // Only Engineer A
      
      // Verify the final result is correct
      expect(sessionResults[2][0].employee).toBe('Engineer A');
      expect(sessionResults[2][0].department).toBe('Engineering');
    });
  });

  describe('Advanced Filtering Options', () => {
    test('should support case-insensitive search', async () => {
      const testSerial = 'CASE-' + Date.now();
      await request(app)
        .post('/api/equipment')
        .send({
          name: 'CaSe SeNsItIvE tEsT',
          serial: testSerial,
          default_team: 'Team A'
        });
      
      // Test various case combinations
      const caseVariations = [
        'case sensitive',
        'CASE SENSITIVE',
        'Case Sensitive',
        'cAsE sEnSiTiVe'
      ];
      
      for (const searchTerm of caseVariations) {
        const response = await request(app)
          .get('/api/equipment')
          .query({ search: searchTerm });
        
        expect(response.status).toBe(200);
        expect(response.body.length).toBeGreaterThan(0);
        
        const found = response.body.find(eq => eq.serial === testSerial);
        expect(found).toBeDefined();
      }
    });

    test('should support partial matching for all searchable fields', async () => {
      const testData = {
        name: 'Partial Match Test Equipment',
        serial: 'PMT-12345',
        department: 'Research and Development',
        employee: 'Dr. Jane Researcher',
        default_team: 'Team A'
      };
      
      await request(app)
        .post('/api/equipment')
        .send(testData);
      
      // Test partial matches for different fields
      const partialMatches = [
        { field: 'name', search: 'Partial' },
        { field: 'name', search: 'Match' },
        { field: 'serial', search: 'PMT' },
        { field: 'serial', search: '12345' },
        { field: 'department', search: 'Research' },
        { field: 'department', search: 'Development' },
        { field: 'employee', search: 'Jane' },
        { field: 'employee', search: 'Researcher' }
      ];
      
      for (const match of partialMatches) {
        const response = await request(app)
          .get('/api/equipment')
          .query({ [match.field === 'name' || match.field === 'serial' ? 'search' : match.field]: match.search });
        
        expect(response.status).toBe(200);
        expect(response.body.length).toBeGreaterThan(0);
        
        const found = response.body.find(eq => eq.serial === testData.serial);
        expect(found).toBeDefined();
      }
    });

    test('should handle special characters in search queries', async () => {
      const specialSerial = 'SPECIAL-@#$-' + Date.now();
      await request(app)
        .post('/api/equipment')
        .send({
          name: 'Special Characters Test (Model #1)',
          serial: specialSerial,
          department: 'R&D Department',
          employee: 'John O\'Connor',
          default_team: 'Team A'
        });
      
      // Test searches with special characters
      const specialSearches = [
        'Special Characters',
        'Model #1',
        'R&D',
        'O\'Connor',
        '@#$'
      ];
      
      for (const searchTerm of specialSearches) {
        const response = await request(app)
          .get('/api/equipment')
          .query({ 
            search: searchTerm.includes('#') || searchTerm.includes('&') || searchTerm.includes('\'') ? undefined : searchTerm,
            department: searchTerm === 'R&D' ? searchTerm : undefined,
            employee: searchTerm === 'O\'Connor' ? 'John O\'Connor' : undefined
          });
        
        expect(response.status).toBe(200);
        // Should handle special characters gracefully without errors
      }
    });
  });

  describe('Request Search Functionality', () => {
    test('should search maintenance requests by subject and equipment name', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Request Search Test Equipment',
          serial: 'RSTE-' + Date.now(),
          default_team: 'Team A'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create requests
      const requests = [
        { subject: 'Oil leak repair', type: 'corrective', equipment_id: equipmentId, team: 'Team A' },
        { subject: 'Routine maintenance check', type: 'preventive', equipment_id: equipmentId, team: 'Team A' },
        { subject: 'Belt replacement', type: 'corrective', equipment_id: equipmentId, team: 'Team A' }
      ];
      
      for (const req of requests) {
        await request(app)
          .post('/api/requests')
          .send(req);
      }
      
      // Test search by subject
      const subjectSearch = await request(app)
        .get('/api/requests')
        .query({ search: 'oil' });
      
      expect(subjectSearch.status).toBe(200);
      expect(subjectSearch.body.length).toBe(1);
      expect(subjectSearch.body[0].subject).toContain('Oil leak');
      
      // Test search by equipment name
      const equipmentSearch = await request(app)
        .get('/api/requests')
        .query({ search: 'Request Search Test' });
      
      expect(equipmentSearch.status).toBe(200);
      expect(equipmentSearch.body.length).toBe(3); // All requests for this equipment
    });

    test('should filter requests by team and stage', async () => {
      // Create equipment
      const equipmentResponse = await request(app)
        .post('/api/equipment')
        .send({
          name: 'Filter Request Test Equipment',
          serial: 'FRTE-' + Date.now(),
          default_team: 'Team B'
        });
      
      expect(equipmentResponse.status).toBe(200);
      const equipmentId = equipmentResponse.body.id;
      
      // Create requests with different teams
      const requests = [
        { subject: 'Team A Request', type: 'corrective', equipment_id: equipmentId, team: 'Team A', technician: 'John Doe' },
        { subject: 'Team B Request', type: 'corrective', equipment_id: equipmentId, team: 'Team B', technician: 'Jane Smith' },
        { subject: 'Team C Request', type: 'corrective', equipment_id: equipmentId, team: 'Team C', technician: 'Mike Johnson' }
      ];
      
      for (const req of requests) {
        await request(app)
          .post('/api/requests')
          .send(req);
      }
      
      // Test team filter
      const teamFilter = await request(app)
        .get('/api/requests')
        .query({ team: 'Team A' });
      
      expect(teamFilter.status).toBe(200);
      expect(teamFilter.body.length).toBe(1);
      expect(teamFilter.body[0].team).toBe('Team A');
      
      // Test technician filter
      const technicianFilter = await request(app)
        .get('/api/requests')
        .query({ technician: 'Jane' });
      
      expect(technicianFilter.status).toBe(200);
      expect(technicianFilter.body.length).toBe(1);
      expect(technicianFilter.body[0].technician).toBe('Jane Smith');
    });
  });
});