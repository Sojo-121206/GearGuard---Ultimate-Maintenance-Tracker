// Test to verify testing framework setup
const fc = require('fast-check');
const { setupTestDatabase, cleanupTestDatabase } = require('./setup');
const { equipmentGen, teamGen } = require('./generators');

describe('Testing Framework Setup', () => {
  let testDb;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
  });

  afterAll(async () => {
    await cleanupTestDatabase(testDb);
  });

  test('should set up test database successfully', () => {
    expect(testDb).toBeDefined();
  });

  test('should have teams table with test data', (done) => {
    testDb.all('SELECT * FROM maintenance_teams', (err, rows) => {
      expect(err).toBeNull();
      expect(rows).toHaveLength(3);
      expect(rows[0].name).toBe('Team A');
      expect(rows[1].name).toBe('Team B');
      expect(rows[2].name).toBe('Team C');
      done();
    });
  });

  test('should generate valid equipment data', () => {
    fc.assert(
      fc.property(equipmentGen(), (equipment) => {
        expect(equipment.name).toBeDefined();
        expect(equipment.serial).toBeDefined();
        expect(equipment.default_team).toBeDefined();
        expect(['active', 'scrapped']).toContain(equipment.status);
        return true;
      }),
      { numRuns: 10 }
    );
  });

  test('should generate valid team data', () => {
    fc.assert(
      fc.property(teamGen(), (team) => {
        expect(team.name).toBeDefined();
        expect(Array.isArray(team.technicians)).toBe(true);
        expect(team.technicians.length).toBeGreaterThan(0);
        return true;
      }),
      { numRuns: 10 }
    );
  });

  test('fast-check integration works', () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer(), (a, b) => {
        return a + b === b + a; // Commutative property
      }),
      { numRuns: 100 }
    );
  });
});