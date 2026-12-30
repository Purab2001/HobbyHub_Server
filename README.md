# 🛠️ HobbyHub Server - REST API & Backend

[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-green)](https://www.mongodb.com/atlas)
[![Express](https://img.shields.io/badge/Express.js-Server-blue)](https://expressjs.com/)
[![Vercel](https://img.shields.io/badge/Vercel-Serverless-black)](https://vercel.com/)

## 🌟 Overview

**HobbyHub Server** is the backend REST API for the HobbyHub platform. It powers group management, user data, and all server-side operations for the HobbyHub client.

- Built with **Node.js** and **Express**
- Uses **MongoDB Atlas** for data storage
- Deployed on **Vercel** for serverless hosting

### Key Links

- **Live Server:** [https://hobby-hub-server.vercel.app](https://hobby-hub-server.vercel.app)
- **Frontend Repository:** [HobbyHub Client](https://github.com/Purab2001/HobbyHub_Client)

## ✨ Features

- **Group Management**: Create, read, update, and delete hobby groups
- **User Management**: Handles user-related data and authentication (via Firebase on client)
- **RESTful API**: Clean, predictable endpoints for all resources
- **CORS Enabled**: Ready for cross-origin requests from the client
- **Environment Config**: Secure credentials via `.env` file

## 🛠️ Tech Stack

- **Node.js** (v26, LTS)
- **Express.js** (v5)
- **MongoDB Node.js Driver** (v8, requires Node.js 22.24+)
- **MongoDB Atlas** (cloud database)
- **Vercel** (deployment)
- **dotenv** (environment variables)
- **CORS** (cross-origin resource sharing)

## 🚀 Getting Started

### Prerequisites

- **Node.js** (v26 LTS)
- **npm** (bundled with Node.js)
- **MongoDB Atlas** account

### Installation & Setup

1. **Clone the repository**

   ```bash
   git clone https://github.com/Purab2001/HobbyHub_Server.git
   cd HobbyHub_Server
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Configure Environment Variables**

   Create a `.env` file in the root directory and add your MongoDB credentials:

   ```env
   DB_USER=yourMongoUser
   DB_PASS=yourMongoPassword
   PORT=3000
   ```

4. **Start the server**

   ```bash
   npm start      # or: npm run dev (restarts on file changes)
   ```

   The server will run on `http://localhost:3000` by default.

## 📂 Project Structure

```
Server/
├── index.js         # Entry point for Vercel and local runs
├── src/
│   ├── createApp.js # Builds the Express app
│   ├── config.js    # Settings from environment variables
│   ├── db.js        # MongoDB connection and indexes
│   ├── middleware/  # Login checks, rate limits, errors
│   ├── routes/      # API routes
│   └── services/    # Group, user and migration logic
├── scripts/         # Command-line tools
└── test/
```

## 🗄️ API Endpoints

Routes marked 🔒 need a Firebase ID token: `Authorization: Bearer <token>`.

- `GET /groups` — List groups. Query: `search`, `category`, `sort` (`newest` or `name`), `page`, `limit`
- `GET /groups/:id` — Get a group by ID
- `POST /groups` 🔒 — Create a group
- `PUT /groups/:id` 🔒 — Update a group (owner only)
- `DELETE /groups/:id` 🔒 — Delete a group (owner only)
- `GET /groups/:id/members` — List members (names and photos only)
- `GET|POST|DELETE /groups/:id/membership` 🔒 — Your role, join, leave
- `PATCH /groups/:id/members/:uid` 🔒 — Set `moderator` or `member` (owner)
- `DELETE /groups/:id/members/:uid` 🔒 — Remove a member (owner or moderator)
- `POST /groups/:id/owner` 🔒 — Transfer ownership
- `GET /users/:uid` — Public profile
- `GET /me`, `PUT /me/profile` 🔒 — Read and edit your profile
- `POST /uploads/group` or `/uploads/avatar` 🔒 — Upload a JPG, PNG or WebP image (up to 4 MB) to Cloudinary
- `PUT /me` 🔒 — Save the signed-in account and claim older groups with its verified email
- `GET /me/groups` 🔒 — List the groups you belong to, with your role

## 🧪 Tests

`npm test` runs against a temporary in-memory MongoDB. The first run downloads it.

## 🔄 Migrating data

```bash
npm run migrate -- --db hobbyhub_dev          # shows what would change
npm run migrate -- --db hobbyhub_dev --apply  # saves the changes
```

Local runs use the `hobbyhub_dev` database. Only the production deployment uses `hobbyhub`. See `.env.example` for all settings.

## 🌐 Deployment

- Deployed on **Vercel** with zero-config Express support (no `vercel.json` needed; `index.js` exports the app).
- Configure environment variables in the Vercel dashboard for production.

## 📬 Contact

Abir Shahadat Purab - [a.s.purab0@gmail.com](mailto:a.s.purab0@gmail.com)

---

Built with ❤️ using Node.js, Express, and MongoDB.

## Events, chat and live updates

| Method and path | Who | What it does |
|---|---|---|
| `GET /events` | anyone | Upcoming events; filter by `category`, `from`, `to`, `lat`, `lng`, `radius` (km) |
| `GET /events/:id`, `/events/:id/attendees` | anyone | One event and who replied |
| `GET /groups/:id/events?when=upcoming\|past` | anyone | A group's events |
| `POST /groups/:id/events`, `PUT /events/:id`, `POST /events/:id/cancel` | owner, moderator | Manage events |
| `GET`, `POST`, `DELETE /events/:id/rsvp` | signed in (members to reply) | Reply, with a waiting list when full |
| `GET`, `POST /groups/:id/messages`, `/events/:id/messages` | members | Chat |
| `DELETE /messages/:id` | author, owner, moderator | Remove a message |
| `POST /reports` | signed in | Report a message, group, event or person |
| `GET /me/events`, `/me/notifications`; `POST /me/notifications/read` | signed in | Your events and notices |
| `GET /cron/reminders` | `CRON_SECRET` | Daily reminders, scheduled in `vercel.json` |

Live updates use Socket.IO on the same server (WebSocket only). Changes are saved through the API first; sockets only say what to reload. The MongoDB adapter shares them between server instances, which needs a replica set (Atlas provides one).
