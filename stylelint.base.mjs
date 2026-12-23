// @d-zero/stylelint-config sets a rule that the installed stylelint no longer has.
// stylelint reports an unknown rule even when it is set to null or disabled by a comment,
// so the rule is deleted from the shared config itself before stylelint loads it: the
// plugins and configs it names resolve only from where it is. Remove this file and extend
// the shared config directly once the two agree.
import base from '@d-zero/stylelint-config/base';

const RULE = 'declaration-block-single-line-max-declarations';
// A warning, not an error: lint keeps passing while it says that this file can go.
if (!(RULE in base.rules)) {
	console.warn(
		`stylelint.base.mjs: the shared config no longer sets ${RULE}. Remove this file and extend @d-zero/stylelint-config/base in .stylelintrc.json.`,
	);
}
delete base.rules[RULE];

export default {
	extends: ['@d-zero/stylelint-config/base'],
};
