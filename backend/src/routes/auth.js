import {Router} from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {query,pool} from "../db.js";
import {authenticate} from "../middleware/auth.js";
import {asyncHandler,ok,bad} from "../utils/http.js";

const r=Router();
function tokenFor(u){return jwt.sign({user_id:u.user_id},process.env.JWT_SECRET,{expiresIn:process.env.JWT_EXPIRES_IN||"1d"});}

r.post("/register",asyncHandler(async(req,res)=>{
  const {full_name,email,phone,password,date_of_birth,gender}=req.body;
  if(!full_name||!password||(!email&&!phone)) return bad(res,400,"Vui lòng nhập họ tên, mật khẩu và email hoặc số điện thoại");
  if(password.length<6) return bad(res,400,"Mật khẩu tối thiểu 6 ký tự");
  const exists=await query("SELECT user_id FROM users WHERE email=? OR phone=? LIMIT 1",[email||null,phone||null]);
  if(exists.length) return bad(res,409,"Email hoặc số điện thoại đã được sử dụng");
  const conn=await pool.getConnection();
  try{
    await conn.beginTransaction();
    const hash=await bcrypt.hash(password,10);
    const [ur]=await conn.execute("INSERT INTO users(email,phone,password_hash,full_name) VALUES(?,?,?,?)",[email||null,phone||null,hash,full_name]);
    const [[role]]=await conn.query("SELECT role_id FROM roles WHERE role_code='CUSTOMER'");
    await conn.execute("INSERT INTO user_roles(user_id,role_id) VALUES(?,?)",[ur.insertId,role.role_id]);
    const code=`MEM${String(ur.insertId).padStart(6,"0")}`;
    await conn.execute("INSERT INTO customer_profiles(customer_id,member_code,date_of_birth,gender) VALUES(?,?,?,?)",[ur.insertId,code,date_of_birth||null,gender||null]);
    await conn.commit();
    ok(res,{token:tokenFor({user_id:ur.insertId}),user:{user_id:ur.insertId,full_name,email,phone,roles:["CUSTOMER"]}},"Đăng ký thành công");
  }catch(e){await conn.rollback();throw e}finally{conn.release()}
}));

r.post("/login",asyncHandler(async(req,res)=>{
  const {login,password}=req.body;
  if(!login||!password) return bad(res,400,"Vui lòng nhập thông tin đăng nhập và mật khẩu");
  const rows=await query(`SELECT u.* FROM users u WHERE (u.email=? OR u.phone=?) LIMIT 1`,[login,login]);
  if(!rows.length) return bad(res,401,"Thông tin đăng nhập không chính xác");
  const u=rows[0];
  const valid=await bcrypt.compare(password,u.password_hash);
  if(!valid) return bad(res,401,"Thông tin đăng nhập không chính xác");
  await query("UPDATE users SET last_login_at=NOW() WHERE user_id=?",[u.user_id]);
  const rr=await query(`SELECT r.role_code,r.role_name FROM user_roles ur JOIN roles r ON r.role_id=ur.role_id WHERE ur.user_id=?`,[u.user_id]);
  ok(res,{token:tokenFor(u),user:{user_id:u.user_id,email:u.email,phone:u.phone,full_name:u.full_name,avatar_url:u.avatar_url,roles:rr}},"Đăng nhập thành công");
}));
r.put("/password", authenticate, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== "string" || !currentPassword ||
      typeof newPassword !== "string" || newPassword.trim().length < 6 ||
      Buffer.byteLength(newPassword, "utf8") > 72) {
    return bad(res, 400, "Mật khẩu mới cần ít nhất 6 ký tự và không vượt quá 72 byte.");
  }
  const [user] = await query("SELECT password_hash FROM users WHERE user_id=?", [req.user.user_id]);
  if (!user || !await bcrypt.compare(currentPassword, user.password_hash)) {
    return bad(res, 400, "Mật khẩu hiện tại không chính xác.");
  }
  if (await bcrypt.compare(newPassword, user.password_hash)) {
    return bad(res, 400, "Mật khẩu mới phải khác mật khẩu hiện tại.");
  }
  const hash = await bcrypt.hash(newPassword, 10);
  const result = await query(
    "UPDATE users SET password_hash=? WHERE user_id=? AND BINARY password_hash=?",
    [hash, req.user.user_id, user.password_hash]
  );
  if (!result.affectedRows) return bad(res, 409, "Mật khẩu đã thay đổi. Vui lòng thử lại.");
  ok(res, null, "Đổi mật khẩu thành công.");
}));

r.get("/me",authenticate,asyncHandler(async(req,res)=>ok(res,req.user)));
export default r;
