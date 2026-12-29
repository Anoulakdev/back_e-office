const express = require("express");
const multer = require("multer");
const router = express.Router();

// controllers
const {
  list,
  listorganize,
  listinternalorganize,
  getById,
  create,
  update,
  updateStatus,
  remove,
} = require("../controllers/userController");
// middleware
const { auth, checkRole } = require("../middleware/auth");

const upload = multer();

router.get("/users", auth, checkRole([1, 5]), list);
router.get("/users/organize", auth, listorganize);
router.get("/users/internalorganize", auth, listinternalorganize);
router.get("/users/:userId", auth, checkRole([1, 5]), getById);
router.post("/users", auth, checkRole([1, 5]), upload.none(), create);
router.put("/users/:userId", auth, checkRole([1, 5]), upload.none(), update);
router.put(
  "/users/updatestatus/:userId",
  auth,
  checkRole([1, 5]),
  upload.none(),
  updateStatus,
);
router.delete("/users/:userId", auth, checkRole([1, 5]), remove);

module.exports = router;
