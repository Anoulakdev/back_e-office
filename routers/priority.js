const express = require("express");
const router = express.Router();

// controllers
const {
  list,
  getById,
  create,
  update,
  remove,
} = require("../controllers/priorityController");
// middleware
const { auth, checkRole } = require("../middleware/auth");

router.get("/prioritys", auth, list);
router.get("/prioritys/:priorityId", auth, getById);
router.post("/prioritys", auth, checkRole([1]), create);
router.put("/prioritys/:priorityId", auth, checkRole([1]), update);
router.delete("/prioritys/:priorityId", auth, checkRole([1]), remove);

module.exports = router;
