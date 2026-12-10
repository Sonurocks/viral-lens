import { Router } from "express";
import multer from "multer";
import { asyncHandler } from "../lib/async-handler";
import { requireAuth } from "../middleware/auth";
import { deleteDocument, ingestDocument, listDocuments } from "../services/document.service";

export const documentRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const isPdf = file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf");
    cb(null, isPdf);
  },
});

documentRouter.use(requireAuth);

documentRouter.get("/", (req, res) => {
  res.json({ documents: listDocuments(req.user!.id) });
});

documentRouter.post("/", upload.single("file"), asyncHandler(async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Upload a PDF file" });
    return;
  }
  const doc = await ingestDocument(req.user!.id, req.file.originalname, req.file.buffer);
  res.status(201).json({ document: doc });
}));

documentRouter.delete("/:id", (req, res) => {
  const ok = deleteDocument(req.user!.id, req.params.id);
  if (!ok) {
    res.status(404).json({ error: "Document not found" });
    return;
  }
  res.json({ ok: true });
});
