# Requirements Document

## Introduction

GearGuard is a comprehensive maintenance management system that enables companies to track their assets (machines, vehicles, computers) and manage maintenance requests for those assets. The system seamlessly connects Equipment (what is broken), Teams (who fix it), and Requests (the work to be done) through intelligent workflows and automation.

## Glossary

- **Equipment**: Physical assets owned by the company that require maintenance
- **Maintenance_Team**: Specialized groups of technicians responsible for specific types of equipment
- **Maintenance_Request**: Work orders for equipment repair or maintenance
- **Technician**: Individual team members who perform maintenance work
- **Stage**: Current status of a maintenance request (New, In Progress, Repaired, Scrap)
- **Corrective_Maintenance**: Unplanned repair work due to equipment breakdown
- **Preventive_Maintenance**: Scheduled routine maintenance to prevent breakdowns
- **Kanban_Board**: Visual workflow management interface for tracking request stages
- **Smart_Button**: Equipment form button showing related maintenance requests with count badge

## Requirements

### Requirement 1: Equipment Asset Management

**User Story:** As a company administrator, I want to manage all company assets in a central database, so that I can track ownership, technical details, and maintenance responsibilities.

#### Acceptance Criteria

1. WHEN creating equipment, THE System SHALL require equipment name, serial number, and default maintenance team
2. WHEN creating equipment, THE System SHALL allow optional department, employee assignment, purchase date, warranty information, and location
3. WHEN equipment is created, THE System SHALL assign a default technician from the specified maintenance team
4. THE System SHALL prevent duplicate serial numbers across all equipment
5. WHEN equipment is marked as scrapped, THE System SHALL prevent new maintenance requests for that equipment
6. THE System SHALL maintain an accurate count of open maintenance requests for each equipment

### Requirement 2: Maintenance Team Organization

**User Story:** As a maintenance manager, I want to organize technicians into specialized teams, so that the right expertise is assigned to appropriate equipment types.

#### Acceptance Criteria

1. THE System SHALL support multiple maintenance teams with unique names
2. WHEN creating a team, THE System SHALL allow assignment of multiple technicians to that team
3. WHEN a maintenance request is created, THE System SHALL automatically assign the equipment's default maintenance team
4. WHEN a request is assigned to a team, THE System SHALL only allow team members to be assigned as technicians
5. THE System SHALL provide predefined teams (Team A, Team B, Team C) with associated technicians

### Requirement 3: Maintenance Request Lifecycle Management

**User Story:** As a technician, I want to manage maintenance requests through their complete lifecycle, so that I can track work from creation to completion.

#### Acceptance Criteria

1. WHEN creating a maintenance request, THE System SHALL require subject, equipment selection, and maintenance team
2. WHEN equipment is selected, THE System SHALL automatically populate the maintenance team and default technician
3. WHEN a request is created, THE System SHALL start it in the "New" stage
4. THE System SHALL support stage transitions: New → In Progress → Repaired
5. THE System SHALL support stage transitions: New → In Progress → Scrap
6. WHEN a request moves to "Repaired" stage, THE System SHALL require hours spent to be recorded
7. WHEN a request moves to "Scrap" stage, THE System SHALL automatically mark the associated equipment as scrapped

### Requirement 4: Corrective Maintenance Workflow

**User Story:** As any system user, I want to report equipment breakdowns, so that repairs can be initiated quickly.

#### Acceptance Criteria

1. WHEN creating a corrective maintenance request, THE System SHALL not require a scheduled date
2. WHEN a corrective request is created, THE System SHALL start it in "New" stage
3. WHEN a technician assigns themselves to a request, THE System SHALL move it to "In Progress" stage
4. WHEN repair work is completed, THE System SHALL allow recording of actual hours spent
5. THE System SHALL track the complete timeline from creation to completion
### Requirement 5: Preventive Maintenance Scheduling

**User Story:** As a maintenance manager, I want to schedule routine maintenance, so that I can prevent equipment breakdowns through proactive care.

#### Acceptance Criteria

1. WHEN creating preventive maintenance, THE System SHALL require a scheduled date
2. WHEN preventive maintenance is scheduled, THE System SHALL display it on the calendar view
3. WHEN the scheduled date arrives, THE System SHALL make the request visible to technicians
4. THE System SHALL allow clicking on calendar dates to create new preventive maintenance requests
5. WHEN preventive maintenance is overdue, THE System SHALL visually indicate this with red coloring

### Requirement 6: Kanban Board Workflow Interface

**User Story:** As a technician, I want to use a visual kanban board to manage my work, so that I can easily track and update request statuses.

#### Acceptance Criteria

1. THE System SHALL display maintenance requests in four columns: New, In Progress, Repaired, Scrap
2. WHEN a user drags a request card between columns, THE System SHALL update the request stage accordingly
3. WHEN displaying request cards, THE System SHALL show subject, equipment name, assigned technician avatar, and relevant dates
4. WHEN a request is overdue, THE System SHALL display it with red visual indicators
5. THE System SHALL show the count of requests in each stage column header
6. WHEN moving a request to "Repaired", THE System SHALL prompt for hours spent if not already recorded

### Requirement 7: Calendar View for Preventive Maintenance

**User Story:** As a maintenance planner, I want to view scheduled preventive maintenance on a calendar, so that I can plan resources and workload effectively.

#### Acceptance Criteria

1. THE System SHALL display a monthly calendar view showing only preventive maintenance requests
2. WHEN preventive maintenance is scheduled, THE System SHALL show it on the appropriate calendar date
3. WHEN clicking on a calendar date, THE System SHALL allow creation of new preventive maintenance for that date
4. THE System SHALL visually distinguish dates with scheduled maintenance from empty dates
5. WHEN preventive maintenance is pending (New stage), THE System SHALL show a clock indicator
### Requirement 8: Equipment Smart Button Integration

**User Story:** As a user viewing equipment details, I want to quickly access related maintenance requests, so that I can understand the maintenance history and current status.

#### Acceptance Criteria

1. WHEN equipment has open maintenance requests, THE System SHALL display a "Maintenance" smart button
2. WHEN clicking the smart button, THE System SHALL show all maintenance requests for that specific equipment
3. THE System SHALL display the count of open requests as a badge on the smart button
4. WHEN equipment has no open requests, THE System SHALL not display the smart button
5. THE System SHALL update the badge count in real-time as requests change status

### Requirement 9: Equipment Search and Filtering

**User Story:** As a user managing many assets, I want to search and filter equipment, so that I can quickly find specific items.

#### Acceptance Criteria

1. WHEN searching equipment, THE System SHALL match against equipment name and serial number
2. THE System SHALL support filtering equipment by status (Active, Scrapped)
3. WHEN filtering by department or employee, THE System SHALL show only matching equipment
4. THE System SHALL provide real-time search results as the user types
5. THE System SHALL maintain search and filter state during the user session

### Requirement 10: Data Persistence and Integrity

**User Story:** As a system administrator, I want reliable data storage, so that maintenance information is preserved and consistent.

#### Acceptance Criteria

1. THE System SHALL persist all equipment, team, and request data in SQLite database
2. WHEN equipment is deleted or scrapped, THE System SHALL maintain referential integrity with existing requests
3. THE System SHALL prevent creation of requests for non-existent or scrapped equipment
4. THE System SHALL automatically update equipment open request counts when request statuses change
5. THE System SHALL validate all required fields before saving data

### Requirement 11: User Interface Responsiveness

**User Story:** As a user on various devices, I want the interface to work well on different screen sizes, so that I can use the system effectively anywhere.

#### Acceptance Criteria

1. WHEN viewing on mobile devices, THE System SHALL stack kanban columns vertically
2. WHEN viewing forms on small screens, THE System SHALL use single-column layouts
3. THE System SHALL maintain touch-friendly interface elements on mobile devices
4. WHEN screen space is limited, THE System SHALL prioritize essential information visibility
5. THE System SHALL provide smooth transitions and animations for better user experience