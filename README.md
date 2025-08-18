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

- **Node.js** (v16+)
- **Express.js** (v4+)
- **MongoDB Atlas** (cloud database)
- **Vercel** (deployment)
- **dotenv** (environment variables)
- **CORS** (cross-origin resource sharing)

## 🚀 Getting Started

### Prerequisites

- **Node.js** (v16+ recommended)
- **npm** (v8+ recommended)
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
   node index.js
   ```

   The server will run on `http://localhost:3000` by default.

## 📂 Project Structure

```
Server/
├── index.js         # Express server & API routes
├── package.json     # Server dependencies
├── .gitignore
└── vercel.json      # Deployment config
```

## 🗄️ API Endpoints

- `GET /groups` — List all groups
- `GET /groups/:id` — Get a group by ID
- `POST /groups` — Create a new group
- `PUT /groups/:id` — Update a group
- `DELETE /groups/:id` — Delete a group

## 🌐 Deployment

- Deployed on **Vercel** for serverless, scalable hosting.
- Configure environment variables in the Vercel dashboard for production.

## 📬 Contact

Abir Shahadat Purab - [a.s.purab0@gmail.com](mailto:a.s.purab0@gmail.com)

---

Built with ❤️ using Node.js, Express, and MongoDB.
