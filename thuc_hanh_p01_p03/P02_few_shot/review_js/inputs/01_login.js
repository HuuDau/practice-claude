import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { db } from "./db.js";

const JWT_SECRET = "demo-secret-123";

export async function login(req, res) {
  var email = req.body.email;
  const password = req.body.password;

  const rows = await db.query("SELECT * FROM users WHERE email = '" + email + "'");
  const user = rows[0];

  const hash = crypto.createHash("md5").update(password).digest("hex");
  if (user.password_hash == hash) {
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET);
    return res.json({ token });
  }
  return res.status(401).json({ error: "Sai email hoặc mật khẩu" });
}
