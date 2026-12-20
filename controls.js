/*Variables*/
var speedVar;
var f = false;
var n = null;
var markersArray = [];
var count =0.00;
var time	;
var second = 0;
var minute = 0;
var hour = 0;
var track;

/*Gets users current longitude and latitude position 
and calls the showPosition function if geolocation is available,
otherwise it displays an error message
- from W3Schools website*/
function getLocation()
  {
  if (navigator.geolocation)
    {
    navigator.geolocation.getCurrentPosition(showPosition,showError);
    }
  else{
          alert('Your device does not support Geolocation!');
        }
  }
/*Uses the getLocation function to display users position on map 
 - Code from W3Schools website, editing done to variable names*/
function showPosition(position)
  {
  lat=position.coords.latitude;
  lon=position.coords.longitude;
  latlon=new google.maps.LatLng(lat, lon)
  map_canvas=document.getElementById('map_canvas')

  var myOptions={
  center:latlon,zoom:14,
  mapTypeId:google.maps.MapTypeId.TERRAIN,
  mapTypeControl:false,
  navigationControlOptions:{style:google.maps.NavigationControlStyle.SMALL}
  };
  var map = new google.maps.Map(document.getElementById("map_canvas"),myOptions);
  var marker=new google.maps.Marker({position:latlon,map:map,title:"Your Location"}); 
  

        // Custom Controls
        var startControlDiv = document.createElement('div');
        var startControl = new startControls(startControlDiv, map);
       
		  var pauseDiv = document.createElement('div');
        var pauseControl = new pauseControls(pauseDiv, map);       
       
		  var locDiv = document.createElement('div');
        var locControl = new loc(locDiv, map);
        
        var resetDiv = document.createElement('div');
        var resetControl = new reset(resetDiv, map);

        startControlDiv.index = 1;
		  pauseDiv.index = 2;
        locDiv.index = 3;
		  resetDiv.index = 4;
        
        map.controls[google.maps.ControlPosition.TOP_RIGHT].push(locDiv);
        map.controls[google.maps.ControlPosition.TOP_RIGHT].push(resetDiv);
		  map.controls[google.maps.ControlPosition.BOTTOM_CENTER].push(startControlDiv);
		  map.controls[google.maps.ControlPosition.BOTTOM_CENTER].push(pauseDiv);
  }
   
 /*Requests geolocation from the user, if available it calls the tracking functions, 
 otherwise it displays an error message*/
function start(){
	if(navigator.geolocation){
    pos();
    getSpeed();
	 countTime() 
	 map.setZoom(14);
   }
   else{
          alert('Your device does not support Geolocation!');
        }
}

/*Gets the users current position and calls findUser*/
function pos(){
	navigator.geolocation.getCurrentPosition(findUser); 
	}
	
/*Uses the position above to place a marker on the map and centre the map. 
It then calls the position above to get a new current position every two seconds.*/ 
function findUser(position){
	
   var userLatLng = new google.maps.LatLng(position.coords.latitude, position.coords.longitude);
    // Do whatever you want with userLatLng.
    var marker = new google.maps.Marker({
        position: userLatLng,
        title: 'Your Location',
        map: map
    });
    
	 markersArray.push(marker);
	 map.setCenter(userLatLng);
    track=setInterval(function(){pos()},2000);
  }
    
/*Gets the users current position and calls showSpeed*/
function getSpeed(){
    navigator.geolocation.getCurrentPosition(showSpeed); 
   }
   
/*Uses the current position information to work out the users speed and displays it.
After 3 seconds it calls the function again for a new current speed*/   
 function showSpeed(position){
 var x=document.getElementById("speeder");
 var speed = position.coords.speed;	
 var s = speed.toFixed(2);
x.innerHTML= speed + " m/s";
speedVar=setInterval(function(){getSpeed()},3000);
 	}

/*Starts a timer when called and adds 0.01 every second to the count variable*/		
	function countTime(){
	var x = document.getElementById("timer");
	var s = second;
	var m = minute;
	var h = hour;
	
	if(second == 59){
	second = 0;
	minute = minute+1;
	
	if(minute == 60){
	minute = 0;
	hour = hour+1;	
		}		
	}	
	else	second=second+1;
	
	
	x.innerHTML=( h + ':' + m + ':' + s );
	time=setTimeout("countTime()",1000);	
		}

/*Pauses the tracking, distance and timer*/
function pauseTrack(){
	
		
	}
  
 /*Stops tracking users position, distance and time then saves the data*/     
 function save(){
 	alert('hi');
 	var x=document.getElementById("speeder");
 	var t= document.getElementById("timer");
	var d= document.getElementById("dist");
 	var answer = confirm("Stop tracking and save progress?")
	
	if (answer){
   clearInterval(speedVar);
	clearTimeout(time);
	
	x.innerHTML="Saved";
	t.innerHTML="Saved";
	d.innerHTML="Saved";
	}
	else{
		return;
	}
   }