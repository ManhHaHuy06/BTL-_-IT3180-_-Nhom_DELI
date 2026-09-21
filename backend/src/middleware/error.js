export function notFound(req,res){res.status(404).json({success:false,message:"API không tồn tại"});}
export function errorHandler(err,req,res,next){
  console.error(err);
  const code=err.code==="ER_DUP_ENTRY"?409:500;
  res.status(code).json({success:false,message:code===409?"Dữ liệu đã tồn tại hoặc bị trùng":(err.message||"Lỗi máy chủ")});
}
