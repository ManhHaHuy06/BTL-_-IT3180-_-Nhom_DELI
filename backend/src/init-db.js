import fs from "fs";import mysql from "mysql2/promise";import dotenv from "dotenv";dotenv.config();
const cfg={host:process.env.DB_HOST||"localhost",port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||"root",password:process.env.DB_PASSWORD||"",multipleStatements:true};
const c=await mysql.createConnection(cfg);
try{const schema=fs.readFileSync(new URL("../../database/01_schema.sql",import.meta.url),"utf8");const seed=fs.readFileSync(new URL("../../database/02_seed.sql",import.meta.url),"utf8");await c.query(schema);await c.query(seed);console.log("Database initialized.");}finally{await c.end()}
