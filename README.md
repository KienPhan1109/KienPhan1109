<div align="center">

# Phan Trung Kiên

**Fullstack Engineer · Microservices & Distributed Systems**

Software Engineering Student at **PTIT (HCMC Campus)** · Team Leader & Tech Lead  
Architecting Zero-Trust API Gateways, sub-10ms Redis engines, and Edge-deployed React applications.

<br />

<a href="mailto:phantrungkien2006@gmail.com">
  <img src="https://img.shields.io/badge/Email-phantrungkien2006%40gmail.com-09090B?style=flat-square&logo=gmail&logoColor=white" alt="Email" />
</a>
<a href="https://fitconnection.com.vn" target="_blank">
  <img src="https://img.shields.io/badge/Production-fitconnection.com.vn-09090B?style=flat-square&logo=cloudflare&logoColor=white" alt="FIT CONNECTION" />
</a>
<a href="https://github.com/KienPhan1109?tab=repositories">
  <img src="https://img.shields.io/badge/GitHub-KienPhan1109-09090B?style=flat-square&logo=github&logoColor=white" alt="GitHub" />
</a>

</div>

---

### About Me

I am a junior Software Engineering student at **Posts and Telecommunications Institute of Technology (PTIT) – Ho Chi Minh City Campus** (`2024 – 2029`), focused on building resilient backend architectures and fast, production-grade web applications using **Java Spring Boot, Node.js (Fastify), React 19, and TypeScript**.

- **Architecture & Leadership:** Served as **Team Leader & Tech Lead** coordinating polyglot and Spring Boot Microservices ecosystems (`8–9 services`, multi-schema PostgreSQL, Docker Compose) under Agile Scrum workflows.
- **Performance & Reliability:** Hands-on experience designing Zero-Trust API Gateways (`JWT RS256/JWKS`, `OAuth2/PKCE`, atomic Redis Lua Token Bucket), `< 10ms` Redis Hash + LWW Lua state engines, Redis Distributed Locks, and fault-tolerant RabbitMQ Priority/DLQ pipelines.
- **Production Delivery:** Shipped live commercial applications to **Cloudflare Workers Assets (Edge)** with build-time **Vite 8 SSR Prerendering** and multi-location **JSON-LD Local SEO**.
- **Recognition & Goal:** **Top 16** at the *Khoi Nguyen Innovation & Startup Idea Competition 2026* (PTIT × Rikkei Education). Currently seeking a **Fullstack Developer Intern** role to contribute directly to real-world enterprise products.

---

### Featured Projects

#### 1. CertMaster — Certification Exam Practice Platform
`Team Leader & Tech Lead` · `10/2026 – Present`  
`React 19 SPA` → `Spring Cloud Gateway (RS256 + Lua)` → `9 Spring Boot Services` → `Redis · RabbitMQ · PostgreSQL 16 (6 Schemas)`

- Architected and coordinated a **9-service Spring Boot** (Java 21) + React 19 SPA ecosystem across **6 PostgreSQL 16 schemas**, containerized with Docker Compose under Agile Scrum workflows.
- Engineered a Zero-Trust **Spring Cloud Gateway** with `JWT RS256 (JWKS)`, filters against HTTP Request Smuggling, Replay Attacks & PKCE, and an atomic **Redis Lua Token Bucket** (`20–200 req/bucket`).
- Built a **120-minute exam engine** persisting answers via **Redis Hash + LWW Lua Script** at **`< 10ms` latency**, using a **Local LRU Cache (4,096 sessions)** for `O(1)` Dynamic TTL, **Redis Distributed Lock** to eliminate **100%** of duplicate submissions, and monthly **Range Partitioning** on `session_answers`.
- Configured **RabbitMQ Topic Exchange** with Priority Queues (`OTP: 10`, `Exam Results: 5`), Exponential Backoff Retry, and **DLQ / Parking Lot Queue** ensuring **0% notification loss**.

---

#### 2. [FIT CONNECTION](https://fitconnection.com.vn) — Women's Gym Chain Production Website
`Frontend Developer` · `10/2026 – 11/2026` · [fitconnection.com.vn](https://fitconnection.com.vn)  
`Vite 8 + React 19` → `Build-time SSR Prerender` → `4-Branch JSON-LD SEO` → `Cloudflare Workers Assets (Edge)`

- Built a **Vite 8 SSR Prerender** pipeline (React 19 + TypeScript) generating static HTML at build-time with **100% asset-hash verification** and **3 manual vendor chunks** (`react`, `bootstrap`, `icons`) for immediate pre-hydration rendering.
- Structured multi-location **JSON-LD Schema** for **4 branches** (`HealthClub`, `GeoCoordinates`, `OfferCatalog` with 3 service tiers, `FAQPage` with 5 Q&As) to maximize Local SEO on Google Search and Google Maps.
- Integrated **Meta Pixel & TikTok Pixel** conversion tracking and automated edge deployment to **Cloudflare Workers Assets** with a custom production domain.

---

#### 3. Synap — Self-Hosted Enterprise Operations & Communication Platform
`Fullstack Engineer (Team ALT + F4)` · `06/2026 – 08/2026` · **Top 16 Khoi Nguyen 2026**  
`React 19 · TipTap` → `Kong API Gateway` → `8 Polyglot Microservices (Node.js · Go · Java)` → `PG · ScyllaDB · Redis · MinIO · LiveKit`

- Developed a self-hosted enterprise platform spanning **8 polyglot microservices** and **7 data/infrastructure stores** (`PostgreSQL`, `ScyllaDB`, `Redis`, `MinIO`, `RabbitMQ`, `LiveKit`), orchestrated via Docker Compose.
- Built the **IAM Service** using **Node.js Fastify + Prisma + TypeBox** featuring **Argon2** hashing, **TOTP 2FA (QR)**, **Snowflake IDs**, multi-device session revocation via `JWT + Redis`, and a **Discord-style Bot API**.
- Configured **Kong API Gateway** routing **8 services** with tiered Rate Limiting (`5–20 req/s`, `100–600 req/min`) protecting **Golang real-time chat** (`WebSocket + ScyllaDB`) and **LiveKit** video; built the Web Client with React 19, Vite 8, TipTap, and TanStack Virtual.

---

### Core Stack

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://skillicons.dev/icons?i=java,spring,nodejs,ts,js,go,react,vite,bootstrap,postgres,mysql,redis,rabbitmq,prisma,docker,nginx,cloudflare,githubactions,git&perline=10&theme=dark" />
  <source media="(prefers-color-scheme: light)" srcset="https://skillicons.dev/icons?i=java,spring,nodejs,ts,js,go,react,vite,bootstrap,postgres,mysql,redis,rabbitmq,prisma,docker,nginx,cloudflare,githubactions,git&perline=10&theme=light" />
  <img alt="Tech Stack" src="https://skillicons.dev/icons?i=java,spring,nodejs,ts,js,go,react,vite,bootstrap,postgres,mysql,redis,rabbitmq,prisma,docker,nginx,cloudflare,githubactions,git&perline=10&theme=dark" />
</picture>

</div>

- **Languages:** Java 21, TypeScript, JavaScript, SQL, C
- **Backend & Architecture:** Spring Boot, Spring Cloud, Spring Security, Spring Data JPA, Node.js (Fastify), Prisma, RESTful API, WebSocket, Microservices, Kong & Spring Cloud Gateway
- **Frontend:** React 19, Vite, HTML5, CSS3, Bootstrap 5, TanStack Query & Virtual, Zustand
- **Data, Messaging & Security:** PostgreSQL 16 (Multi-Schema, Partitioning), MySQL, Redis (Hash, Lua, Distributed Lock), RabbitMQ (Topic, Priority, DLQ), ScyllaDB, MinIO, JWT (RS256/JWKS), OAuth2/PKCE, Argon2, TOTP 2FA
- **Infrastructure:** Docker, Docker Compose, Git, GitHub Actions, Nginx, Cloudflare Workers/Pages

---

### Honors & Certificates

- **Top 16 — Innovation & Startup Idea Competition – Khoi Nguyen** *(08/2026)* · PTIT HCMC × Rikkei Education · *Project: Synap (Team ALT + F4)*
- **CESDT — Java Programming** *(06/2026)*
- **CESDT — Database Design and SQL** *(04/2026)*

---

### Contribution Activity

<div align="center">

<!-- Custom Growing Contribution Snake (Vercel Monochrome · Dark & Light Adaptive) -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/KienPhan1109/KienPhan1109/output/github-snake-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/KienPhan1109/KienPhan1109/output/github-snake-light.svg" />
  <img alt="Growing Contribution Snake" src="https://raw.githubusercontent.com/KienPhan1109/KienPhan1109/output/github-snake-dark.svg" width="100%" />
</picture>

</div>
