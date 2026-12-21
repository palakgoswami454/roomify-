import { Link } from "react-router-dom";
import PageTransition from "./PageTransition";
import FurnitureGlyph from "./FurnitureGlyph";

export default function EmptyState({ title, text, action }) {
  return (
    <PageTransition>
      <div className="mx-auto flex max-w-lg flex-col items-center px-5 py-28 text-center">
        <div className="arch flex aspect-[3/4] w-40 items-end justify-center bg-linen pb-8 text-sage-deep">
          <FurnitureGlyph category="sofa" className="w-24" />
        </div>
        <h1 className="mt-8 text-[2.6rem] text-olive">{title}</h1>
        <p className="mt-3 leading-relaxed text-ink/65">{text}</p>
        {action && (
          <Link to={action.to} className="btn btn-primary mt-8">
            {action.label}
          </Link>
        )}
      </div>
    </PageTransition>
  );
}
