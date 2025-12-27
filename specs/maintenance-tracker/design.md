# Design Document

## Overview

GearGuard is a full-stack maintenance management system built with Node.js/Express backend, SQLite database, and vanilla JavaScript frontend. The system implements a three-tier architecture connecting Equipment assets, Maintenance Teams, and Maintenance Requests through intelligent workflows and real-time UI updates.

The design leverages existing backend infrastructure while completing missing frontend features including calendar integration, smart buttons, overdue indicators, and enhanced user experience elements.

## Architecture

### System Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Frontend      │    │   Backend       │    │   Database      │
│   (Browser)     │◄──►│   (Node.js)     │◄──►│   (SQLite)      │
│                 │    │                 │    │                 │
│ • HTML/CSS/JS   │    │ • Express API   │    │ • equipment     │
│ • Kanban Board  │    │ • Business      │    │ • requests      │
│ • Calendar View │    │   Logic         │    │ • teams         │
│ • Forms         │    │ • Data Layer    │    │                 │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

### Data Flow Architecture

```
User Action → Frontend → API Call → Backend Logic → Database → Response → UI Update
```

## Components and Interfaces

### Backend Components (Existing)

#### 1. Equipment Management API
- **Endpoint**: `/api/equipment`
- **Methods**: GET, POST, PUT
- **Features**: CRUD operations, search, filtering, status management
- **Auto-fill Logic**: Provides team/technician data for request creation

#### 2. Maintenance Request API
- **Endpoint**: `/api/requests`
- **Methods**: GET, POST, PUT
- **Features**: Lifecycle management, stage transitions, business rule enforcement
- **Kanban Support**: Stage-based filtering and updates

#### 3. Calendar API
- **Endpoint**: `/api/calendar/preventive`
- **Methods**: GET
- **Features**: Date-range filtering for preventive maintenance

#### 4. Teams API
- **Endpoint**: `/api/teams`
- **Methods**: GET
- **Features**: Team and technician data for dropdowns

### Frontend Components (Existing + Missing)

#### 1. Navigation System ✅
- **Status**: Complete
- **Features**: Tab switching, responsive design

#### 2. Equipment Management ✅
- **Status**: Complete
- **Features**: CRUD forms, search, filtering, equipment cards

#### 3. Kanban Board ✅ (Needs Enhancement)
- **Status**: Functional, needs visual improvements
- **Missing**: Overdue indicators, technician avatars, enhanced drag-drop feedback

#### 4. Calendar View ❌
- **Status**: Missing Implementation
- **Required**: Monthly calendar, preventive request display, click-to-create

#### 5. Smart Buttons ❌
- **Status**: Missing Implementation
- **Required**: Equipment maintenance button with badge counts

## Data Models

### Equipment Model
```javascript
{
  id: string,
  name: string,
  serial: string,
  department: string,
  employee: string,
  purchase_date: string,
  warranty_end: string,
  location: string,
  default_team: string,
  default_tech: string,
  status: 'active' | 'scrapped',
  open_requests: number,
  created_at: string
}
```

### Maintenance Request Model
```javascript
{
  id: string,
  subject: string,
  type: 'corrective' | 'preventive',
  equipment_id: string,
  team: string,
  technician: string,
  scheduled_date: string,
  stage: 'new' | 'in_progress' | 'repaired' | 'scrap',
  hours_spent: number,
  created_at: string,
  updated_at: string
}
```

### Team Model
```javascript
{
  id: number,
  name: string,
  technicians: string[] // JSON array
}
```
## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property Reflection

After analyzing all acceptance criteria, several properties can be consolidated to eliminate redundancy:

- Equipment creation validation properties can be combined into comprehensive form validation
- Stage transition properties can be unified into workflow validation
- Auto-fill properties can be merged into business logic validation
- UI display properties can be consolidated into interface consistency checks

### Core Properties

**Property 1: Equipment Creation Validation**
*For any* equipment creation attempt, the system should accept it if and only if it contains name, serial number, and default maintenance team, with unique serial numbers across all equipment
**Validates: Requirements 1.1, 1.2, 1.4**

**Property 2: Equipment-Team Assignment Consistency**
*For any* equipment with a specified maintenance team, the assigned default technician should be a member of that team
**Validates: Requirements 1.3, 2.4**

**Property 3: Request Auto-fill Accuracy**
*For any* maintenance request creation where equipment is selected, the maintenance team and default technician fields should be automatically populated with the equipment's default values
**Validates: Requirements 2.3, 3.2**

**Property 4: Request Stage Workflow Validation**
*For any* maintenance request, stage transitions should only be allowed according to the valid paths: New → In Progress → Repaired, or New → In Progress → Scrap
**Validates: Requirements 3.4, 3.5**

**Property 5: Scrap Cascade Logic**
*For any* maintenance request moved to "Scrap" stage, the associated equipment should automatically be marked as "scrapped" status
**Validates: Requirements 3.7**

**Property 6: Preventive Maintenance Scheduling**
*For any* preventive maintenance request, it should require a scheduled date and appear in calendar queries for that date
**Validates: Requirements 5.1, 5.2**

**Property 7: Overdue Request Identification**
*For any* preventive maintenance request where the scheduled date is past the current date and stage is not "repaired" or "scrap", it should be flagged as overdue
**Validates: Requirements 5.5, 6.4**

**Property 8: Open Request Count Accuracy**
*For any* equipment, the open_requests count should equal the number of maintenance requests with stages "new" or "in_progress" for that equipment
**Validates: Requirements 1.6, 8.3, 10.4**

**Property 9: Smart Button Display Logic**
*For any* equipment, the maintenance smart button should be displayed if and only if the equipment has open maintenance requests (count > 0)
**Validates: Requirements 8.1, 8.4**

**Property 10: Search and Filter Consistency**
*For any* search query on equipment, results should include only equipment where the name or serial number contains the search term
**Validates: Requirements 9.1**

**Property 11: Data Persistence Round-trip**
*For any* valid equipment, team, or request data, storing it to the database and then retrieving it should produce equivalent data
**Validates: Requirements 10.1**

## Error Handling

### Input Validation Errors
- **Missing Required Fields**: Return 400 Bad Request with specific field names
- **Duplicate Serial Numbers**: Return 409 Conflict with descriptive message
- **Invalid Equipment References**: Return 404 Not Found for non-existent equipment
- **Invalid Stage Transitions**: Return 400 Bad Request with valid transition options

### Business Logic Errors
- **Scrapped Equipment Requests**: Prevent creation with 400 Bad Request
- **Invalid Team Member Assignment**: Return 400 Bad Request with valid team members
- **Missing Scheduled Date**: Return 400 Bad Request for preventive maintenance

### Database Errors
- **Connection Failures**: Return 500 Internal Server Error with retry guidance
- **Constraint Violations**: Return 409 Conflict with specific constraint information
- **Transaction Failures**: Rollback changes and return 500 with error details

## Testing Strategy

### Dual Testing Approach
The system will use both unit testing and property-based testing for comprehensive coverage:

- **Unit tests**: Verify specific examples, edge cases, and error conditions
- **Property tests**: Verify universal properties across all inputs
- Both approaches are complementary and necessary for complete validation

### Property-Based Testing Configuration
- **Framework**: fast-check for JavaScript property-based testing
- **Iterations**: Minimum 100 iterations per property test
- **Test Tags**: Each property test tagged with format: **Feature: maintenance-tracker, Property {number}: {property_text}**

### Unit Testing Focus Areas
- API endpoint integration testing
- Database constraint validation
- UI component interaction testing
- Error condition handling
- Edge cases for business logic

### Test Data Generation
- **Equipment Generator**: Random valid equipment with various team assignments
- **Request Generator**: Random requests with different types and stages
- **Date Generator**: Past, present, and future dates for scheduling tests
- **Team Generator**: Valid team structures with multiple technicians