import { declareComponent } from "@webflow/react";
import { props } from "@webflow/data-types";
import { Tag } from "./Tag";

export default declareComponent(Tag, {
  name: "Tag",
  description: "Pill label for categories and tags",
  group: "WeirdSF",
  props: {
    label: props.Text({ name: "Label", defaultValue: "Haunted" }),
    variant: props.Variant({
      name: "Variant",
      options: ["Light", "Dark", "Outline"],
      defaultValue: "Light",
    }),
  },
});
