const express = require("express");
const router = express.Router();

// controllers
const {
  list,
  getById,
  getdocument,
  create,
  update,
  remove,
  assign,
  listdepartment,
  removeall,
  updateClosure,
} = require("../controllers/director/docdirectorController");
// middleware
const { auth, checkRole } = require("../middleware/auth");

router.get("/docdirectors", auth, list);
router.get("/docdirectors/listdepartment", auth, listdepartment);
router.get("/docdirectors/:docdirectorId", auth, getById);
router.get("/docdirectors/getdocument/:docdirectorId", auth, getdocument);
router.post("/docdirectors", auth, checkRole([4, 6]), create);
router.post("/docdirectors/assignto", auth, assign);
router.put("/docdirectors/updateclosure/:docdirectorId", auth, updateClosure);
router.put("/docdirectors/:docdirectorId", auth, update);
router.delete("/docdirectors/removeall", auth, removeall);
router.delete("/docdirectors/:docdirectorId", auth, remove);

module.exports = router;
