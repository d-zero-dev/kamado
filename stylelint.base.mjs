// @d-zero/stylelint-config sets a rule that the installed stylelint no longer has.
// stylelint reports an unknown rule even when it is set to null or disabled by a comment,
// so the rule is deleted from the shared config itself before stylelint loads it: the
// plugins and configs it names resolve only from where it is. Remove this file and extend
// the shared config directly once the two agree.
import base from '@d-zero/stylelint-config/base';

delete base.rules['declaration-block-single-line-max-declarations'];

export default {
	extends: ['@d-zero/stylelint-config/base'],
};
