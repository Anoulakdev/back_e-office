const express = require("express");
const router = express.Router();

// controllers
const {
  list,
  getById,
  create,
  update,
  remove,
} = require("../controllers/rolemenuController");
// middleware
const { auth, checkRole } = require("../middleware/auth");

router.get("/rolemenus", auth, list);
router.get("/rolemenus/:rolemenuId", auth, getById);
router.post("/rolemenus", auth, checkRole([1]), create);
router.put("/rolemenus/:rolemenuId", auth, checkRole([1]), update);
router.delete("/rolemenus/:rolemenuId", auth, checkRole([1]), remove);

module.exports = router;
