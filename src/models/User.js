import mongoose from 'mongoose';

const UserSchema = new mongoose.Schema(
  {
    companyid: { type: String, required: true, unique: true, index: true },
    birthdate: { type: Date, required: true },
    firstname: { type: String, required: true },
    lastname: { type: String, required: true },
    department: { type: String },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    // Legacy single group field kept for backward compatibility; prefer 'groups'
    group: { type: String },
    groups: { type: [String], default: undefined }
  },
  { timestamps: true }
);

// Ensure date is stored normalized to UTC midnight for reliable comparison
UserSchema.pre('save', function (next) {
  if (this.isModified('birthdate') && this.birthdate) {
    const d = new Date(this.birthdate);
    const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    this.birthdate = utc;
  }
  // Normalize groups: if legacy 'group' is set and groups not set, derive groups
  if ((!this.groups || this.groups.length === 0) && this.group) {
    this.groups = [this.group];
  }
  // If both exist, ensure 'group' mirrors first of 'groups'
  if (Array.isArray(this.groups) && this.groups.length > 0) {
    this.group = this.groups[0];
  }
  next();
});

export default mongoose.model('User', UserSchema);
