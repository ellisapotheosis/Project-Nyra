import mongoose, { Schema, Document } from "mongoose";
import { IRole } from "../types/auth.types";

export interface IRoleDocument extends Omit<IRole, "_id">, Document {}

const RoleSchema = new Schema<IRoleDocument>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
    },
    permissions: [
      {
        type: String,
        required: true,
      },
    ],
    isSystem: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        const json = ret as Record<string, unknown>;
        delete json.__v;
        return ret;
      },
    },
  }
);

// Prevent deletion of system roles
RoleSchema.pre("deleteOne", { document: true, query: false }, function () {
  if (this.isSystem) {
    throw new Error("Cannot delete system role");
  }
});

export const Role = mongoose.model<IRoleDocument>("Role", RoleSchema);
