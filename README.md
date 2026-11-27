# GPS Stego Tracker (MERN)

Three separate folders:

| Folder | Role | Port |
|--------|------|------|
| `backend` | Shared API + MongoDB | 5000 |
| `user-frontend` | User login / register + camera GPS capture | 5173 |
| `admin-frontend` | Admin login + decode panel | 5174 |

## Logins (different apps & credentials)

| App | URL | Email | Password |
|-----|-----|-------|----------|
| **Admin** | http://localhost:5174 | `admin@gps.com` | `admin123` |
| **User** | http://localhost:5173 | `user@gps.com` (or register) | `user123` |

- Admin cannot sign in on the User app.
- Users cannot sign in on the Admin app.

## Default steganography password

- Set in `backend/.env` as `STEGO_PASSWORD` (default: `gps-stego-key`)
- Must match `user-frontend` `VITE_STEGO_PASSWORD`
- Applied automatically in the background on every user capture (users never see it)
- Shown only on the **Admin dashboard** (Show / Hide / Copy)

## Setup

```bash
# MongoDB must be running
cd backend && npm install && npm run seed && npm run dev

# Terminal 2 — User app
cd user-frontend && npm install && npm run dev

# Terminal 3 — Admin app
cd admin-frontend && npm install && npm run dev
```

## Flow

1. **User app (5173):** login → capture photo → GPS stamped bottom-right → auto stego encode with default password → upload  
2. **Admin app (5174):** admin login → see default stego password → decode captures / PNG → coordinates + timespan  
