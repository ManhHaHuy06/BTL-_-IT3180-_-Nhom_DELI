import {Router} from "express";
import {query} from "../db.js";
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
   WHERE ${where}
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


 const d=(await query(`
   SELECT
     d.*,
     o.order_id
   FROM deliveries d
   JOIN orders o
     ON o.order_id=d.order_id
   WHERE d.delivery_id=?
 `,[req.params.id]))[0];

 if(!d)
   return bad(res,404,"Không tìm thấy đơn giao hàng");


 // Shipper chỉ được cập nhật đơn được phân công cho mình
 if(
   req.user.roles.includes("DELIVERY_STAFF") &&
   d.delivery_staff_id!==req.user.user_id
 ){
   return bad(res,403,"Đơn hàng chưa được phân công cho bạn");
 }


 await query(`
   UPDATE deliveries
   SET
     delivery_status=?,
     failure_reason=?,
     proof_image_url=?,
     picked_up_at=IF(?='PICKED_UP',NOW(),picked_up_at),
     delivered_at=IF(?='DELIVERED',NOW(),delivered_at)
   WHERE delivery_id=?
 `,[
   status,
   failure_reason||null,
   proof_image_url||null,
   status,
   status,
   req.params.id
 ]);


 const map={
   PICKED_UP:"DELIVERING",
   DELIVERING:"DELIVERING",
   DELIVERED:"DELIVERED",
   FAILED:"DELIVERY_FAILED",
   RETURNED:"CANCELLED"
 };

 if(map[status]){

   await query(`
     UPDATE orders
     SET order_status=?
     WHERE order_id=?
   `,[
     map[status],
     d.order_id
   ]);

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
 await query(`
   UPDATE deliveries
   SET
     delivery_staff_id=?,
     delivery_status='ASSIGNED',
     assigned_at=NOW()
   WHERE order_id=?
 `,[
   delivery_staff_id,
   order_id
 ]);


 // Đơn hàng đã sẵn sàng giao
 await query(`
   UPDATE orders
   SET order_status='READY_FOR_DELIVERY'
   WHERE order_id=?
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