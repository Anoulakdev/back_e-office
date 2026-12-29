const express = require("express");
const router = express.Router();

// controllers
const {
  department,
  division,
  office,
  unit,
  subunit,
  positiongroup,
  positioncode,
  position,
  employee,
} = require("../controllers/hrmController");

// middleware
const { auth, checkRole } = require("../middleware/auth");

router.post("/syncdepartment", auth, checkRole([1]), department);
router.post("/syncdivision", auth, checkRole([1]), division);
router.post("/syncoffice", auth, checkRole([1]), office);
router.post("/syncunit", auth, checkRole([1]), unit);
router.post("/syncsubunit", auth, checkRole([1]), subunit);
router.post("/syncpositiongroup", auth, checkRole([1]), positiongroup);
router.post("/syncpositioncode", auth, checkRole([1]), positioncode);
router.post("/syncposition", auth, checkRole([1]), position);
router.post("/syncemployee", auth, checkRole([1]), employee);

module.exports = router;
