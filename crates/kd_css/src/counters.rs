//! Counts of the work the crate does, for the tests that hold a cost to the size of the input: a
//! test of the time is as long as the machine is slow and says nothing when it is fast, and the
//! number of times something is looked at does not. In a build that is not a test `bump` does
//! nothing.
//!
//! Each crate that counts has these lines of its own: `cfg(test)` holds only for the crate whose
//! tests are built, so counters in a crate they share would have to be there in every build.

#[cfg(test)]
pub(crate) use counting::{bump, get, reset};

#[cfg(test)]
mod counting {
	use std::cell::RefCell;
	use std::collections::BTreeMap;

	thread_local! {
		static COUNTS: RefCell<BTreeMap<&'static str, u64>> = const { RefCell::new(BTreeMap::new()) };
	}

	pub(crate) fn bump(name: &'static str) {
		COUNTS.with(|c| *c.borrow_mut().entry(name).or_default() += 1);
	}

	pub(crate) fn get(name: &'static str) -> u64 {
		COUNTS.with(|c| c.borrow().get(name).copied().unwrap_or(0))
	}

	pub(crate) fn reset() {
		COUNTS.with(|c| c.borrow_mut().clear());
	}
}

#[cfg(not(test))]
#[inline]
pub(crate) fn bump(_name: &'static str) {}
