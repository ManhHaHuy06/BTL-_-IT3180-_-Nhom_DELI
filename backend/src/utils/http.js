export function asyncHandler(fn) {
  return (req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
}
export function ok(res, data, message = "OK") {
  res.json({ success:true, message, data });
}
export function bad(res, status, message) {
  res.status(status).json({ success:false, message });
}
