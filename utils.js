// Test utilities for GearGuard
const request = require('supertest');

// Helper function to create test equipment
const createTestEquipment = async (app, equipmentData = {}) => {
  const defaultEquipment = {
    name: 'Test Equipment',
    serial: 'TEST-001',
    department: 'Test Department',
    employee: 'Test Employee',
    purchase_date: '2023-01-01',
    warranty_end: '2025-01-01',
    location: 'Test Location',
    default_team: 'Team A',
    default_tech: 'John Doe'
  };

  const equipment = { ...defaultEquipment, ...equipmentData };
  
  const response = await request(app)
    .post('/api/equipment')
    .send(equipment)
    .expect(200);
    
  return response.body;
};

// Helper function to create test maintenance request
const createTestRequest = async (app, requestData = {}) => {
  // First create equipment if not provided
  let equipmentId = requestData.equipment_id;
  if (!equipmentId) {
    const equipment = await createTestEquipment(app);
    equipmentId = equipment.id;
  }

  const defaultRequest = {
    subject: 'Test Maintenance Request',
    type: 'corrective',
    equipment_id: equipmentId,
    team: 'Team A',
    technician: 'John Doe'
  };

  const maintenanceRequest = { ...defaultRequest, ...requestData };
  
  const response = await request(app)
    .post('/api/requests')
    .send(maintenanceRequest)
    .expect(200);
    
  return response.body;
};

// Helper function to get all equipment
const getAllEquipment = async (app) => {
  const response = await request(app)
    .get('/api/equipment')
    .expect(200);
    
  return response.body;
};

// Helper function to get all requests
const getAllRequests = async (app) => {
  const response = await request(app)
    .get('/api/requests')
    .expect(200);
    
  return response.body;
};

// Helper function to update request stage
const updateRequestStage = async (app, requestId, stage, hoursSpent = 0) => {
  const response = await request(app)
    .put(`/api/requests/${requestId}`)
    .send({ stage, hours_spent: hoursSpent })
    .expect(200);
    
  return response.body;
};

// Helper function to get teams
const getTeams = async (app) => {
  const response = await request(app)
    .get('/api/teams')
    .expect(200);
    
  return response.body;
};

// Helper function to wait for async operations
const waitFor = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Helper function to generate unique serial numbers
let serialCounter = 1;
const generateUniqueSerial = () => {
  return `TEST-${String(serialCounter++).padStart(3, '0')}`;
};

// Helper function to generate unique equipment names
let nameCounter = 1;
const generateUniqueName = () => {
  return `Test Equipment ${nameCounter++}`;
};

// Helper function to validate equipment structure
const validateEquipmentStructure = (equipment) => {
  const requiredFields = ['id', 'name', 'serial', 'default_team', 'status', 'open_requests', 'created_at'];
  const optionalFields = ['department', 'employee', 'purchase_date', 'warranty_end', 'location', 'default_tech'];
  
  // Check required fields
  for (const field of requiredFields) {
    if (!(field in equipment)) {
      throw new Error(`Missing required field: ${field}`);
    }
  }
  
  // Validate field types
  if (typeof equipment.name !== 'string' || equipment.name.length === 0) {
    throw new Error('Equipment name must be a non-empty string');
  }
  
  if (typeof equipment.serial !== 'string' || equipment.serial.length === 0) {
    throw new Error('Equipment serial must be a non-empty string');
  }
  
  if (!['active', 'scrapped'].includes(equipment.status)) {
    throw new Error('Equipment status must be "active" or "scrapped"');
  }
  
  if (typeof equipment.open_requests !== 'number' || equipment.open_requests < 0) {
    throw new Error('Equipment open_requests must be a non-negative number');
  }
  
  return true;
};

// Helper function to validate request structure
const validateRequestStructure = (request) => {
  const requiredFields = ['id', 'subject', 'type', 'equipment_id', 'team', 'stage', 'hours_spent', 'created_at', 'updated_at'];
  const optionalFields = ['technician', 'scheduled_date'];
  
  // Check required fields
  for (const field of requiredFields) {
    if (!(field in request)) {
      throw new Error(`Missing required field: ${field}`);
    }
  }
  
  // Validate field types and values
  if (typeof request.subject !== 'string' || request.subject.length === 0) {
    throw new Error('Request subject must be a non-empty string');
  }
  
  if (!['corrective', 'preventive'].includes(request.type)) {
    throw new Error('Request type must be "corrective" or "preventive"');
  }
  
  if (!['new', 'in_progress', 'repaired', 'scrap'].includes(request.stage)) {
    throw new Error('Request stage must be one of: new, in_progress, repaired, scrap');
  }
  
  if (typeof request.hours_spent !== 'number' || request.hours_spent < 0) {
    throw new Error('Request hours_spent must be a non-negative number');
  }
  
  return true;
};

// Helper function to count open requests for equipment
const countOpenRequests = (requests, equipmentId) => {
  return requests.filter(req => 
    req.equipment_id === equipmentId && 
    ['new', 'in_progress'].includes(req.stage)
  ).length;
};

module.exports = {
  createTestEquipment,
  createTestRequest,
  getAllEquipment,
  getAllRequests,
  updateRequestStage,
  getTeams,
  waitFor,
  generateUniqueSerial,
  generateUniqueName,
  validateEquipmentStructure,
  validateRequestStructure,
  countOpenRequests
};