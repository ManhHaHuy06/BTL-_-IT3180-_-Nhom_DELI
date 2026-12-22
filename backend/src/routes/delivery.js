import { refundCancelledOrder } from "../cancellation.js";
import { orderChanged } from "../supportRealtime.js";
import {Router} from "express";
import {query,pool} from "../db.js";
import {authenticate,requireRoles} from "../middleware/auth.js";
import {asyncHandler,ok,bad} from "../utils/http.js";

const r=Router();

r.use(authenticate,requireRoles("DELIVERY_STAFF","CS_MANAGER"));


// ============================================================
// 1. LẤY DANH SÁCH NHÂN VIÊN VẬN CHUYỂN
// Chỉ quản lý được phép xem danh sách shipper
// ============================================================
r.get("/staff",requireRoles("CS_MANAGER"),asyncHandler(async(req,res)=>{

 const rows=await query(`
   SELECT
     u.user_id,
     u.full_name,
     u.email,
     u.phone
   FROM users u
   JOIN user_roles ur
     ON ur.user_id=u.user_id
   JOIN roles r
     ON r.role_id=ur.role_id
   WHERE r.role_code='DELIVERY_STAFF'
     AND u.status='ACTIVE'
   ORDER BY u.full_name
 `);

 ok(res,rows);
}));


// ============================================================
// 2. LẤY DANH SÁCH ĐƠN GIAO NHẬN
// DELIVERY_STAFF: chỉ thấy đơn của mình
// CS_MANAGER: thấy tất cả đơn
// ============================================================
r.get("/",asyncHandler(async(req,res)=>{

 const isShipper=req.user.roles.includes("DELIVERY_STAFF");

 const where=isShipper
   ?"d.delivery_staff_id=?"
   :"1=1";

 const p=isShipper
   ?[req.user.user_id]
   :[];

 const rows=await query(`
   SELECT
     d.*,
     o.order_code,
     o.recipient_name,
     o.recipient_phone,
     o.delivery_address,
     o.total_amount,
     u.full_name AS delivery_staff_name
   FROM deliveries d
   JOIN orders o
     ON o.order_id=d.order_id
   LEFT JOIN users u
     ON u.user_id=d.delivery_staff_id
   WHERE d.delivery_status <> 'CANCELLED' AND ${where}
   ORDER BY d.updated_at DESC
 `,p);

 ok(res,rows);
}));


// ============================================================
// 3. SHIPPER CẬP NHẬT TRẠNG THÁI GIAO HÀNG
// ============================================================
r.patch("/:id",asyncHandler(async(req,res)=>{

 const {
   status,
   failure_reason,
   proof_image_url
 }=req.body;

 const allowed=[
   "PICKED_UP",
   "DELIVERING",
   "DELIVERED",
   "FAILED",
   "RETURNED"
 ];

 if(!allowed.includes(status))
   return bad(res,400,"Trạng thái giao hàng không hợp lệ");


 const c=await pool.getConnection();
 try {
   await c.beginTransaction();
   const [[order]]=await c.execute(
     "SELECT order_id,order_status,customer_id,payment_status FROM orders WHERE order_id=(SELECT order_id FROM deliveries WHERE delivery_id=?) FOR UPDATE",
     [req.params.id]
   );
   const [[d]]=await c.execute("SELECT * FROM deliveries WHERE delivery_id=? FOR UPDATE",[req.params.id]);
   if(!order || !d){
     await c.rollback();
     return bad(res,404,"Không tìm thấy đơn giao hàng");
   }
   if(req.user.roles.includes("DELIVERY_STAFF") && d.delivery_staff_id!==req.user.user_id){
     await c.rollback();
     return bad(res,403,"Đơn hàng chưa được phân công cho bạn");
   }
   const next={ASSIGNED:["PICKED_UP"],PICKED_UP:["DELIVERING"],DELIVERING:["DELIVERED","FAILED"],FAILED:["RETURNED"]};
   if(order.order_status==="CANCELLED" || !next[d.delivery_status]?.includes(status)){
     await c.rollback();
     return bad(res,409,order.order_status==="CANCELLED" ? "Khách hàng đã hủy đơn này." : "Trạng thái giao hàng đã thay đổi.");
   }
   const map={PICKED_UP:"DELIVERING",DELIVERING:"DELIVERING",DELIVERED:"DELIVERED",FAILED:"DELIVERY_FAILED",RETURNED:"CANCELLED"};
   await c.execute(`UPDATE deliveries SET delivery_status=?, failure_reason=?, proof_image_url=?,
     picked_up_at=IF(?='PICKED_UP',NOW(),picked_up_at), delivered_at=IF(?='DELIVERED',NOW(),delivered_at)
     WHERE delivery_id=?`,[status,failure_reason||null,proof_image_url||null,status,status,d.delivery_id]);
   if(map[status]==="CANCELLED" && !await refundCancelledOrder(c, order)){
     await c.rollback();
     return bad(res,409,"Không tìm thấy giao dịch đã thanh toán hợp lệ.");
   }
   await c.execute("UPDATE orders SET order_status=? WHERE order_id=?",[map[status],d.order_id]);
   await c.execute("INSERT INTO delivery_status_histories(delivery_id,status,note,updated_by) VALUES(?,?,?,?)",
     [d.delivery_id,status,failure_reason||null,req.user.user_id]);
   await c.commit();
   orderChanged(req, order.order_id, order.customer_id, d.delivery_staff_id);
 } catch(err) {
   await c.rollback();
   throw err;
 } finally {
   c.release();
 }
 ok(res,null,"Đã cập nhật giao nhận");

}));


// ============================================================
// 4. QUẢN LÝ PHÂN CÔNG SHIPPER
// WAITING_ASSIGNMENT -> ASSIGNED
// ============================================================
r.post("/assign",requireRoles("CS_MANAGER"),asyncHandler(async(req,res)=>{

 const {
   order_id,
   delivery_staff_id
 }=req.body;


 if(!order_id || !delivery_staff_id)
   return bad(res,400,"Thiếu order_id hoặc delivery_staff_id");


 // Kiểm tra shipper có tồn tại và có role DELIVERY_STAFF
 const staff=(await query(`
   SELECT
     u.user_id,
     u.full_name
   FROM users u
   JOIN user_roles ur
     ON ur.user_id=u.user_id
   JOIN roles r
     ON r.role_id=ur.role_id
   WHERE u.user_id=?
     AND r.role_code='DELIVERY_STAFF'
     AND u.status='ACTIVE'
 `,[delivery_staff_id]))[0];

 if(!staff)
   return bad(res,400,"Nhân viên vận chuyển không hợp lệ");


 // Kiểm tra đơn hàng
 const order=(await query(`
   SELECT
     order_id,
     order_status
   FROM orders
   WHERE order_id=?
 `,[order_id]))[0];

 if(!order)
   return bad(res,404,"Không tìm thấy đơn hàng");


 // Kiểm tra delivery
 const delivery=(await query(`
   SELECT
     delivery_id,
     delivery_status
   FROM deliveries
   WHERE order_id=?
 `,[order_id]))[0];

 if(!delivery)
   return bad(res,404,"Đơn hàng chưa có yêu cầu giao hàng");


 // Phân công
 const assigned=await query(`UPDATE deliveries SET delivery_staff_id=?,
     delivery_status='ASSIGNED',
     assigned_at=NOW() WHERE order_id=? AND delivery_status IN ('WAITING_ASSIGNMENT','ASSIGNED') AND picked_up_at IS NULL
 `,[
   delivery_staff_id,
   order_id
 ]);


 if(!assigned.affectedRows) return bad(res,409,"Đơn không còn chờ nhận hàng.");
 // Đơn hàng đã sẵn sàng giao
 await query(`
   UPDATE orders
   SET order_status='READY_FOR_DELIVERY' WHERE order_id=? AND order_status IN ('CONFIRMED','PREPARING','READY_FOR_DELIVERY')
 `,[order_id]);


 // Lưu lịch sử giao nhận
 await query(`
   INSERT INTO delivery_status_histories(
     delivery_id,
     status,
     note,
     updated_by
   )
   VALUES(
     ?,
     'ASSIGNED',
     ?,
     ?
   )
 `,[
   delivery.delivery_id,
   `Da phan cong cho ${staff.full_name}`,
   req.user.user_id
 ]);


 ok(
   res,
   {
     delivery_id:delivery.delivery_id,
     delivery_staff_id:delivery_staff_id
   },
   "Đã phân công giao hàng"
 );

}));


export default r;