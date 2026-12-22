import { createServer } from "node:http";
import { attachSupportSocket } from "./supportRealtime.js";
import express from "express";import cors from "cors";import dotenv from "dotenv";import {query,pool} from "./db.js";import auth from "./routes/auth.js";import products from "./routes/products.js";import customers from "./routes/customers.js";import cart from "./routes/cart.js";import orders from "./routes/orders.js";import promotions from "./routes/promotions.js";import support from "./routes/support.js";import reports from "./routes/reports.js";import delivery from "./routes/delivery.js";import pos from "./routes/pos.js";import reviews from "./routes/reviews.js";import {notFound,errorHandler} from "./middleware/error.js";
dotenv.config();const app=express();app.use(cors({origin:process.env.CORS_ORIGIN || true,credentials:false}));app.use(express.json({limit:"2mb"}));app.get("/api/health",async(req,res)=>{try{await query("SELECT 1");res.json({success:true,message:"API + MySQL OK"})}catch(e){res.status(503).json({success:false,message:"Không kết nối được MySQL"})}});
app.use("/api/auth",auth);app.use("/api/products",products);app.use("/api/customers",customers);app.use("/api/cart",cart);app.use("/api/orders",orders);app.use("/api/promotions",promotions);app.use("/api/support",support);app.use("/api/reports",reports);app.use("/api/delivery",delivery);app.use("/api/pos",pos);app.use("/api/reviews",reviews);
app.use(notFound);app.use(errorHandler);const port=Number(process.env.PORT||3000);const server=createServer(app);
attachSupportSocket(app, server);
server.listen(port,()=>console.log(`CSKH API running at http://localhost:${port}`));
process.on("SIGINT",async()=>{await pool.end();process.exit(0)});
