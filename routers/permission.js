const express = require("express");
const router = express.Router();

// controllers
const {
  list,
  getById,
  create,
  update,
  remove,
} = require("../controllers/permissionController");
// middleware
const { auth, checkRole } = require("../middleware/auth");

router.get("/permissions", auth, list);
router.get("/permissions/:permissionId", auth, getById);
router.post("/permissions", auth, checkRole([1]), create);
router.put("/permissions/:permissionId", auth, checkRole([1]), update);
router.delete("/permissions/:permissionId", auth, checkRole([1]), remove);

module.exports = router;
