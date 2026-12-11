# SAHAYA – Pilgrim Assistance Network

Safe, Accessible and Assisted Pilgrimage for Everyone

SAHAYA is a digital pilgrim assistance platform designed to support elderly people and persons with disabilities during large-scale pilgrimage events such as Godavari Pushkaralu.

The platform connects pilgrims, help desk staff, volunteers, and administrators through a unified system to make pilgrimage services more accessible, organised, and efficient.

---

## Problem Statement

During large-scale pilgrimage events, elderly pilgrims and persons with disabilities may face challenges such as:

- Long walking distances and crowded pathways.
- Difficulty accessing bathing areas and essential facilities.
- Limited availability of wheelchairs and assistance services.
- Difficulty locating accessible washrooms, food facilities, and medical centres.
- Delays in connecting pilgrims with nearby volunteers.
- Challenges in managing advance bookings, walk-in registrations, and assistance requests.

SAHAYA aims to address these challenges through a centralised digital assistance network.

---

## Our Solution

SAHAYA provides a unified platform that manages pilgrim registrations, accessibility requirements, resource availability, and on-ground assistance.

The platform consists of four interfaces:

### 1. Public Pilgrim Website
- Book assistance in advance without creating an account.
- Check booking status using a booking ID and verified mobile number.
- Request wheelchair, assisted bathing, and escort services.
- Explore accessible facilities through the Feature Guide.
- View important announcements and assistance information.

### 2. Help Desk Dashboard
- Verify advance bookings.
- Register walk-in pilgrims.
- Manage wheelchair issue and return.
- Check in pilgrims when they arrive.
- Assign available volunteers after physical check-in.
- Monitor pending requests and assistance activities.

### 3. Volunteer Dashboard
- View assigned assistance requests.
- Receive tasks based on role, location, availability, and skills.
- Update task progress.
- Manage wheelchair return tasks.
- Report issues and complete assigned services.

### 4. Main Admin Dashboard
- Manage bookings, Ghats, and time slots.
- Monitor wheelchair inventory.
- Manage volunteers and help desk staff.
- Update accessible facility information.
- Monitor crowd and safety status.
- View reports and operational activity.

---

## Key Features

|Feature | Description 
| Advance Booking | Register pilgrims before their visit. |
| Walk-in Registration | Help Desk registration for pilgrims without advance bookings. |
| IVR Booking Support | Phone-based booking through an integrated IVR service. |
| Slot Allocation | Allocate arrival windows based on safe capacity and available resources. |
| Wheelchair Management | Track wheelchair availability, issue, and return. |
| Volunteer Assignment | Assign volunteers after the pilgrim completes physical check-in. |
| Feature Guide | Locate accessible washrooms, food, drinking water, medical centres, and help desks. |
| Ghat Management | Manage approved accessible Ghats and their operational status. |
| Notifications | Send booking confirmations and important updates. |
| Safety Monitoring | Suspend allocations when a Ghat or service becomes unsafe. |

---

## How SAHAYA Works

1. Registration: A pilgrim registers through the public website, Help Desk, or IVR.
2. Booking ID: The system generates a unique booking ID.
3. Resource Allocation: Before the visit, the system checks slot capacity, wheelchair availability, Ghat status, and staffing capacity.
4. Confirmation: The pilgrim receives a confirmed arrival window when the required resources are available.
5. Physical Check-in: The pilgrim visits the Help Desk and verifies the booking.
6. Volunteer Assignment: An appropriate volunteer is assigned based on the assistance required and current availability.
7. Assistance: The volunteer provides the assigned service.
8. Completion: The Help Desk and system update the service and resource status.

---

## Technology Stack

The following technologies are proposed for the platform:

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React.js | Interactive user interfaces |
| Language | TypeScript | Type-safe development |
| Styling | Tailwind CSS | Responsive and accessible UI |
| Backend | Node.js | Server-side application |
| API Framework | Express.js | REST API development |
| Database | PostgreSQL | Centralised relational data storage |
| Authentication | Firebase Authentication | Staff and volunteer authentication |
| Cache | Redis | Faster access to frequently used data |
| Cloud | Google Cloud Platform | Hosting and scalable infrastructure |
| Notifications | SMS/IVR Provider Integration | Booking updates and phone assistance |

*The technology stack and integrations may evolve during development.*

---

## System Architecture

SAHAYA follows a modular backend architecture with a central database.

Core modules include:

- Authentication and Role Management
- Pilgrim Registration and Booking
- Slot Allocation
- Ghat Management
- Wheelchair Inventory
- Volunteer Management
- Help Desk Operations
- Feature Guide Management
- Notifications
- Reports and Audit Logs

The modular architecture supports easier maintenance and future scaling.

---

## Accessibility and User Experience

SAHAYA is designed with elderly pilgrims and persons with disabilities in mind.

- Large and readable text.
- Clearly visible buttons and instructions.
- High-contrast colour combinations.
- Simple registration workflow.
- Telugu, Hindi, and English language support.
- Accessible navigation and screen-reader support.
- Clear information about available facilities.

---

## Project Goals

- Improve accessibility during large-scale pilgrimage events.
- Reduce waiting time for assistance services.
- Improve wheelchair and volunteer resource management.
- Provide reliable information about accessible facilities.
- Coordinate online, offline, and phone-based registrations.
- Support safer and more organised pilgrim assistance.

---

## Future Enhancements

- Live facility availability updates.
- GPS-based volunteer proximity matching.
- Multilingual voice assistance.
- Real-time operational analytics.
- Integration with authorised emergency and public service systems.
- Advanced crowd and resource forecasting.

---

## Project Status

**Development in Progress**

SAHAYA is being developed as a prototype with the goal of evolving into a practical, scalable pilgrim assistance platform.

---

## Contributors

Developed as a project focused on accessibility, public service, and technology-driven social impact.

---

## Vision

**Making every pilgrimage more accessible, organised, and comfortable — because everyone deserves the opportunity to participate.**
