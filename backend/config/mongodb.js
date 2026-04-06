import mongoose from "mongoose";

const connectDB = async () => {
  const mongoUri = process.env.MONGODB_URI?.trim();

  if (!mongoUri || mongoUri.includes("Paste Your Mongo URI")) {
    console.warn("⚠ MONGODB_URI not configured — MongoDB features disabled");
    return;
  }

  if (
    !mongoUri.startsWith("mongodb://") &&
    !mongoUri.startsWith("mongodb+srv://")
  ) {
    console.warn("⚠ Invalid MONGODB_URI — MongoDB features disabled");
    return;
  }

  mongoose.connection.on("connected", () => {
    console.log("DB Connected");
  });

  mongoose.connection.on("error", (err) => {
    console.error("MongoDB connection error:", err.message);
  });

  const hasQuery = mongoUri.includes("?");
  const [baseUri, queryString = ""] = mongoUri.split("?");
  const pathAfterProtocol = baseUri.replace(/^mongodb(\+srv)?:\/\//, "");
  const hasDatabaseInPath = /\/[^/]+$/.test(pathAfterProtocol);

  const cleanBase = baseUri.endsWith("/") ? baseUri.slice(0, -1) : baseUri;
  const connectionUri = hasDatabaseInPath
    ? mongoUri
    : `${cleanBase}/merfee${hasQuery ? `?${queryString}` : ""}`;

  try {
    await mongoose.connect(connectionUri);
  } catch (error) {
    console.warn(`⚠ MongoDB connection failed: ${error.message}`);
  }
};

export default connectDB;
