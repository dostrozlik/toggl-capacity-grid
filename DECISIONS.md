# Decisions

Yours to write, not your AI's. Short is good — bullets are fine, and half a page is
plenty. We read this first.

## What did the spec not tell you?

There are things this brief doesn't specify. Which ones did you hit, what did you decide,
and why?

- Are weekends supposed to be able to be counted as working days for some people? - I decided to keep them off, as to properly set this up it would need a change in the database
- If a task is set to go over the weekend, should the hours per day for Saturday and Sunday be done before/after the weekend? - I decided as no, as to do it properly it would require change 1)
- Are the working hours per week supposed to be distributed evenly per day or are they individual per worker? - I decided to do a max of 8 hours per day for worker and distributed the working hours evenly between the 5 days - any individual setting would need to be saved into the database
- Should changing the workers hours apply historically as well - I decided yes, as again doing it differently would need me to change database structure

## What did you notice that looked wrong?

Anything in the output that didn't match what you expected. Whether you fixed it or left
it, we want to know you saw it.

- Eli Nakamura having 0h capacity, but he has assigned work, it doesn't make sense in the state the app is in - I left it as it is
- Ana Ferreira has identical half hour assignments 

## What did the AI get wrong that you caught?

One concrete example. Every real session has one.

- It thought "try it now" when talking about the setup of docker and the plan for the task meant to start developing
- more concrete: Added naming of columns as week + starting day, which was confusing when filtering in the middle of the week

## What would you do differently with a week?

- I would add a per day setup as well. As schedules of people are not as simple as hours per week divided by 5.. This means adding a way to add the hours that person works on each day (including weekend) -> this would also allow more precise time management as the tasks are set up to days not weeks.
- make the UI more usable for managers:
   - Add filters to see people with too much/too little work on their plate
   - Add filtering by project, add filtering by user name
- Make sure the UI works with multiple managers at once - Now it always takes the last one - there should be some check and alert for the manager that the row hase changed
- tweek the way changing the hours works with the order. Now ordering by working hours and changing it to a different value makes the row disappear out of the page instantly, there should be some delay at least so user can double check
- Go through the code more in depth.. It's my first time using Go, which meant that I spent more time reviewing the code..

