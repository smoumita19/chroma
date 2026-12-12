import { useMemo } from 'react';
import type { ThemePalette } from '../types/theme';
import { sampleColors } from './sampleColors';

/** A made-up website wearing the theme. Decorative: nothing in it can be used. */
export function SamplePage({ palette, name }: { palette: ThemePalette; name: string }) {
  const colors = useMemo(() => sampleColors(palette), [palette]);
  return (
    <div className="sample" style={colors} role="img" aria-label={`A sample website in ${name}`}>
      <div className="sample__header">
        <strong>Fieldnotes</strong>
        <span className="sample__input">Search notes</span>
      </div>
      <div className="sample__body">
        <div className="sample__side">
          <b>Library</b>
          <span>Recent</span>
          <span>Shared</span>
          <span>Archive</span>
        </div>
        <div className="sample__main">
          <h3>Mapping the river path</h3>
          <p>
            Walked from the old mill to the bridge. <u>See the route</u>
          </p>
          <div className="sample__card">
            <div>
              <b>Weekly goal</b>
              <em>Outdoors</em>
            </div>
            <small>12 of 18 km walked</small>
            <i>
              <i />
            </i>
            <div>
              <span className="sample__primary">Add a walk</span>
              <span className="sample__secondary">Details</span>
            </div>
          </div>
          <p className="sample__error">Photo upload failed. Try again.</p>
        </div>
      </div>
    </div>
  );
}
