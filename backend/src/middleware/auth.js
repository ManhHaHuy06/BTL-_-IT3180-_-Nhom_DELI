import jwt from "jsonwebtoken";
import { query } from "../db.js";

export async function userFromToken(token) {
    const payload=jwt.verify(token,process.env.JWT_SECRET);
    const rows=await query(`
      SELECT u.user_id,u.email,u.phone,u.full_name,u.avatar_url,u.status,
             GROUP_CONCAT(r.role_code) roles
      FROM users u
      LEFT JOIN user_roles ur ON ur.user_id=u.user_id
      LEFT JOIN roles r ON r.role_id=ur.role_id
      WHERE u.user_id=? GROUP BY u.user_id`,[payload.user_id]);
    if (!rows.length || rows[0].status !== "ACTIVE") return null;
    return { ...rows[0], roles: rows[0].roles?.split(",") || [], exp: payload.exp };
}

export async function authenticate(req,res,next){
  try {
    const header=req.headers.authorization||"";
    if(!header.startsWith("Bearer ")) return res.status(401).json({success:false,message:"Chưa đăng nhập"});
    const token=header.slice(7);
    const user = await userFromToken(token);
    if (!user) return res.status(401).json({success:false,message:"Tài khoản không hợp lệ"});
    const { exp, ...profile } = user;
    req.user = profile;
    next();
  } catch(e){ return res.status(401).json({success:false,message:"Phiên đăng nhập không hợp lệ hoặc đã hết hạn"}); }
}
export const requireRoles=(...roles)=>(req,res,next)=>{
  if(!roles.some(r=>req.user.roles.includes(r))) return res.status(403).json({success:false,message:"Bạn không có quyền thực hiện chức năng này"});
  next();
};
