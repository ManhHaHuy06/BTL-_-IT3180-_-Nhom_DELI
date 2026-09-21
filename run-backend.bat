@echo off
cd backend
if not exist .env copy .env.example .env
call npm install
call npm run init-db
call npm run dev
