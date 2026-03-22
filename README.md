# Vemu Library Management System

A hierarchical Library Management System (LMS) with role-based access control for Admin, Librarian, and Patron users.

## 📁 Project Structure

```
ProjectAiLMS/
├── server.js                    # Express server entry point
├── package.json                 # Node.js dependencies
├── .env                        # Environment variables (local)
├── .env.example                # Environment template
├── schema.sql                  # Database schema
├── config/                     # Configuration files
│   ├── db.js                   # PostgreSQL connection pool
│   ├── logger.js               # Logging utility
│   └── mailer.js               # Email service (stub)
├── middleware/                 # Express middleware
│   ├── auth.js                 # JWT authentication & authorization
│   └── errorHandler.js         # Global error handler
├── routes/                     # API route handlers
│   ├── auth.js                 # Authentication routes
│   ├── users.js                # User management
│   ├── books.js                # Book catalog
│   ├── circulation.js          # Checkout/Checkin
│   ├── requests.js             # Book requests
│   ├── reserves.js             # Book reservations
│   ├── procurement.js          # Procurement management
│   ├── reports.js              # Reports & analytics
│   ├── system.js               # System administration
│   ├── notifications.js        # User notifications
│   └── audit.js                # Audit logs
├── controllers/                # Business logic
│   ├── authController.js       # Auth logic
│   ├── circulationController.js# Circulation logic
│   └── [other controllers]     # Additional controllers
├── frontend/                   # Frontend static files
│   ├── index.html              # Main page
│   ├── admin.html              # Admin dashboard
│   ├── librarian.html          # Librarian dashboard
│   ├── log.html                # Logs page
│   ├── assets/                 # Static assets
│   └── js/                     # Frontend JavaScript
│       ├── auth.js             # Auth logic
│       └── dashboard.js        # Dashboard logic
└── logs/                       # Application logs (auto-created)
```

## 🚀 Setup & Installation

### Prerequisites
- **Node.js** 20+ 
- **PostgreSQL** 12+
- **npm** or **yarn**

### Installation Steps

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   - Copy `.env.example` to `.env`
   - Update database credentials and JWT secrets:
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

3. **Setup PostgreSQL database:**
   ```bash
   psql -U postgres -f schema.sql
   ```

4. **Start the server:**
   ```bash
   # Development with auto-reload
   npm run dev
   
   # Production
   npm start
   ```

The server will run on `http://localhost:4000`

## 📝 API Endpoints

| Route | Method | Description |
|-------|--------|-------------|
| `/health` | GET | Health check |
| `/api/auth/login` | POST | User login |
| `/api/auth/me` | GET | Get current user |
| `/api/users` | GET/POST | User management |
| `/api/books` | GET/POST | Book catalog |
| `/api/circulation` | GET | Circulation records |
| `/api/circulation/checkout` | POST | Checkout book |
| `/api/circulation/checkin` | POST | Checkin book |

## 🔐 Authentication

- JWT-based authentication
- Role-based access control (RBAC)
- Supports: Admin, Librarian, Patron roles

## 📅 Scheduled Tasks (Cron)

- **Midnight**: Overdue check & notification
- **2 AM**: Database backup

## 🐛 Troubleshooting

### Server won't start
- Check PostgreSQL is running
- Verify `.env` configuration
- Check database connection settings

### Database connection fails
- Ensure PostgreSQL service is running
- Verify credentials in `.env`
- Check database exists: `createdb vemu_db`

### CORS errors in frontend
- Update `CORS_ORIGINS` in `.env`
- Ensure frontend origin matches configuration

## 📄 License

ISC

## 👥 Contributors

Your name here
