import express from 'express';
import { getProducts, getProductById, getHomepage } from '../Controller/productController.js';
import { publicLimiter } from '../Middleware/rateLimiters.js';

const router = express.Router();

router.get("/", publicLimiter, getProducts);
router.get("/home", publicLimiter, getHomepage);
router.get("/:id", publicLimiter, getProductById);

export default router;
