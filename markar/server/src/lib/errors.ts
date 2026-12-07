export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
export const bad = (code: string, message: string, details?: unknown) => new AppError(400, code, message, details);
export const unauthorized = (message = "يرجى تسجيل الدخول") => new AppError(401, "unauthorized", message);
export const forbidden = (message = "ليست لديك صلاحية لهذا الإجراء") => new AppError(403, "forbidden", message);
export const notFound = (message = "غير موجود") => new AppError(404, "not_found", message);
export const conflict = (code: string, message: string) => new AppError(409, code, message);
