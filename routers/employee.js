const express = require("express");
const router = express.Router();

// controllers
const {
  list,
  getById,
  create,
  update,
} = require("../controllers/employeeController");
// middleware
const { auth, checkRole } = require("../middleware/auth");

router.get("/employees", auth, list);
router.get("/employees/:emp_code", auth, getById);
router.post("/employees", auth, checkRole([1, 5]), create);
router.put("/employees/:emp_code", auth, checkRole([1, 5]), update);

module.exports = router;
