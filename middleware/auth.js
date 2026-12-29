const jwt = require("jsonwebtoken");

exports.auth = (req, res, next) => {
  try {
    const authHeader = req.header("authorization");

    if (!authHeader) {
      return res.status(401).json({
        message: "No token, authorization denied!!",
      });
    }

    const [scheme, token] = authHeader.split(" ");

    if (!/^Bearer$/i.test(scheme) || !token) {
      return res.status(401).json({
        message: "Authorization format is Bearer <token>",
      });
    }

    jwt.verify(token, process.env.JWT_SECRET, (err, decode) => {
      if (err) {
        const message =
          err.name === "TokenExpiredError"
            ? "Token is expired"
            : "Invalid token";
        return res.status(401).json({ message });
      }
      req.user = decode;
      next();
    });
  } catch (err) {
    console.error("Something went wrong in auth middleware:", err);
    return res.status(500).json({ message: "Server Error!!" });
  }
};

exports.checkRole = (roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(Number(req.user.roleId))) {
      return res.status(403).json({ message: "Access denied!!" });
    }
    next();
  };
};
