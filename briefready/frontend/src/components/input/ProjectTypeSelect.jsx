import Segmented from "../common/Segmented";
import { PROJECT_TYPES } from "../../utils/constants";

export default function ProjectTypeSelect({ value, onChange }) {
  return (
    <Segmented
      label="Project type"
      options={PROJECT_TYPES}
      value={value}
      onChange={onChange}
    />
  );
}
