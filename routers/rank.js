const express = require("express");
const router = express.Router();

// controllers
const {
  list,
  getById,
  create,
  update,
  remove,
} = require("../controllers/rankController");
// middleware
const { auth, checkRole } = require("../middleware/auth");

router.get("/ranks", auth, list);
router.get("/ranks/:rankId", auth, getById);
router.post("/ranks", auth, checkRole([1]), create);
router.put("/ranks/:rankId", auth, checkRole([1]), update);
router.delete("/ranks/:rankId", auth, checkRole([1]), remove);

module.exports = router;
