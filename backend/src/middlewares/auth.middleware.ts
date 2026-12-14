import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { query } from "../config/db";

export interface AuthUser {
  id: string | number;
  email: string;
  role: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export const authenticateToken = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1]; // Bearer <token>

  if (!token) {
    res.status(401).json({
      success: false,
      message: "Vui lòng đăng nhập để tiếp tục (Thiếu token)",
    });
    return;
  }

  const secret = process.env.JWT_SECRET || "ezspace_jwt_secret_capstone_2026";

  jwt.verify(token, secret, async (err, decoded) => {
    if (err || !decoded || typeof decoded !== "object") {
      res.status(403).json({
        success: false,
        message: "Phiên đăng nhập hết hạn hoặc token không hợp lệ",
      });
      return;
    }

    const userPayload = decoded as AuthUser;
    try {
      const check = await query("SELECT status, role FROM users WHERE id = $1 LIMIT 1", [userPayload.id]);
      const row = check.rows[0];
      if (!row || row.status !== "active") {
        res.status(403).json({
          success: false,
          message: "Tài khoản đã bị khóa hoặc tạm ngưng hoạt động.",
        });
        return;
      }
      req.user = { ...userPayload, role: row.role || userPayload.role };
      next();
    } catch (dbErr) {
      console.error("[Auth] Không thể kiểm tra trạng thái tài khoản:", dbErr);
      res.status(503).json({
        success: false,
        message: "Hệ thống đang bận, vui lòng thử lại sau.",
      });
    }
  });
};

export const optionalAuthenticateToken = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return next();
  }

  const secret = process.env.JWT_SECRET || "ezspace_jwt_secret_capstone_2026";
  jwt.verify(token, secret, (err, decoded) => {
    if (!err && decoded) {
      req.user = decoded as AuthUser;
    }
    next();
  });
};
