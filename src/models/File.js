import mongoose from 'mongoose';

const FileSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    originalName: { type: String, required: true },
    displayName: { type: String },
    path: { type: String, required: true },
    uploadDate: { type: Date, default: Date.now },
    groups: [{ type: String }]
  },
  { timestamps: true }
);

export default mongoose.model('File', FileSchema);
